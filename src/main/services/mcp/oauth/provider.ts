import path from 'node:path'

import { loggerService } from '@logger'
import { getConfigDir } from '@main/utils/file'
import type { OAuthClientProvider } from '@modelcontextprotocol/sdk/client/auth'
import type {
  OAuthClientInformation,
  OAuthClientInformationMixed,
  OAuthTokens
} from '@modelcontextprotocol/sdk/shared/auth'
import open from 'open'
import { sanitizeUrl } from 'strict-url-sanitise'

import { JsonFileStorage } from './storage'
import type { OAuthProviderOptions } from './types'

const logger = loggerService.withContext('MCP:OAuthClientProvider')

/**
 * Grace window (ms) during which invalidateCredentials('tokens') is suppressed
 * after a successful token save. This covers the race where a concurrent
 * refreshAuthorization() fails with InvalidGrantError and the SDK tries to
 * clear tokens that were just refreshed by the winning call.  Persisted in
 * storage so it survives across provider re-instantiation (e.g. after a ping
 * failure triggers a reconnect).
 */
const INVALIDATE_GUARD_MS = 60_000

export class McpOAuthClientProvider implements OAuthClientProvider {
  private storage: JsonFileStorage
  public readonly config: Required<OAuthProviderOptions>
  // Mutex to prevent concurrent token save operations from racing.
  // When multiple 401s arrive simultaneously, the SDK may call
  // auth() → refreshAuthorization() → saveTokens() concurrently.
  // This mutex ensures token writes are sequential so the last writer wins.
  private refreshLock: Promise<void> = Promise.resolve()

  constructor(options: OAuthProviderOptions) {
    const configDir = path.join(getConfigDir(), 'mcp', 'oauth')
    this.config = {
      serverUrlHash: options.serverUrlHash,
      callbackPort: options.callbackPort || 12346,
      callbackPath: options.callbackPath || '/oauth/callback',
      configDir: options.configDir || configDir,
      clientName: options.clientName || 'Cherry Studio',
      clientUri: options.clientUri || 'https://github.com/CherryHQ/cherry-studio'
    }
    this.storage = new JsonFileStorage(this.config.serverUrlHash, this.config.configDir)
  }

  get redirectUrl(): string {
    return `http://127.0.0.1:${this.config.callbackPort}${this.config.callbackPath}`
  }

  get clientMetadata() {
    return {
      redirect_uris: [this.redirectUrl],
      token_endpoint_auth_method: 'none',
      grant_types: ['authorization_code', 'refresh_token'],
      response_types: ['code'],
      client_name: this.config.clientName,
      client_uri: this.config.clientUri
    }
  }

  async clientInformation(): Promise<OAuthClientInformation | undefined> {
    return this.storage.getClientInformation()
  }

  async saveClientInformation(info: OAuthClientInformationMixed | undefined): Promise<void> {
    await this.storage.saveClientInformation(info)
  }

  async tokens(): Promise<OAuthTokens | undefined> {
    return this.storage.getTokens()
  }

  async saveTokens(tokens: OAuthTokens | undefined): Promise<void> {
    // Serialize token writes to prevent concurrent refresh operations from
    // clobbering each other.  When multiple 401s arrive simultaneously, the SDK
    // may call auth() → refreshAuthorization() → saveTokens() concurrently.
    // This mutex ensures token writes are sequential, so the last writer wins
    // with the most recent tokens rather than a stale refresh overwriting a fresh one.
    const prev = this.refreshLock
    let release!: () => void
    this.refreshLock = new Promise<void>((resolve) => {
      release = resolve
    })
    try {
      await prev
      await this.storage.saveTokens(tokens)
      if (tokens) {
        const now = Date.now()
        await this.storage.setLastTokenSaveAt(now)
      }
    } finally {
      release()
    }
  }

  async redirectToAuthorization(authorizationUrl: URL): Promise<void> {
    try {
      // Open the browser to the authorization URL
      await open(sanitizeUrl(authorizationUrl.toString()))
      logger.debug('Browser opened automatically.')
    } catch (error) {
      logger.error('Could not open browser automatically.')
      throw error // Let caller handle the error
    }
  }

  async saveCodeVerifier(codeVerifier: string): Promise<void> {
    await this.storage.saveCodeVerifier(codeVerifier)
  }

  async codeVerifier(): Promise<string> {
    return this.storage.getCodeVerifier()
  }

  /**
   * Invalidates stored credentials when the SDK detects they are no longer valid.
   * This method is called by the MCP SDK when it encounters authentication errors
   * like InvalidGrantError (expired refresh token) or InvalidClientError.
   *
   * @param scope - The scope of credentials to invalidate:
   *   - 'all': Clear all authentication data (client info, tokens, verifier)
   *   - 'tokens': Clear only access and refresh tokens
   *   - 'client': Clear only client registration information
   *   - 'verifier': Clear only the PKCE code verifier
   */
  async invalidateCredentials(scope: 'all' | 'client' | 'tokens' | 'verifier'): Promise<void> {
    logger.debug(`Invalidating credentials with scope: ${scope}`)

    switch (scope) {
      case 'all':
        // Clear all authentication information
        await this.storage.clear()
        logger.info('Cleared all OAuth credentials')
        break

      case 'tokens':
        // The SDK calls this on InvalidGrantError (expired/revoked refresh token)
        // and then retries authInternal(), which falls through to a new authorization
        // flow since no refresh_token is available. Client registration is preserved
        // so the user only needs to re-consent, not re-register.
        //
        // Guard: if a concurrent or recent refresh just saved new tokens (within
        // INVALIDATE_GUARD_MS), skip clearing. This happens when N concurrent 401s
        // trigger N parallel auth() calls:
        //   Call A: refreshAuthorization(X) succeeds → saveTokens(newTokens)
        //   Call B: refreshAuthorization(X) fails → InvalidGrantError → invalidateCredentials('tokens')
        // Without the guard, Call B wipes Call A's fresh tokens → forced full re-auth popup.
        // The guard timestamp is persisted in storage so it survives across provider
        // re-instantiation (e.g. after a ping failure triggers a reconnect).
        const lastSave = await this.storage.getLastTokenSaveAt()
        if (lastSave && Date.now() - lastSave < INVALIDATE_GUARD_MS) {
          logger.info(
            `Skipping token invalidation — tokens were saved ${Math.round((Date.now() - lastSave) / 1000)}s ago (within ${INVALIDATE_GUARD_MS / 1000}s guard window)`
          )
          break
        }
        await this.storage.saveTokens(undefined)
        logger.info('Cleared OAuth tokens (access and refresh tokens)')
        break

      case 'client':
        // Clear client registration information
        // Note: This requires re-registration with the authorization server
        await this.storage.saveClientInformation(undefined)
        logger.info('Cleared OAuth client information')
        break

      case 'verifier':
        // Clear PKCE code verifier
        await this.storage.saveCodeVerifier('')
        logger.info('Cleared OAuth code verifier')
        break

      default:
        logger.warn(`Unknown invalidation scope: ${scope}`)
    }
  }
}
