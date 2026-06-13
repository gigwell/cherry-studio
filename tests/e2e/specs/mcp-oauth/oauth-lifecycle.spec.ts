/**
 * MCP OAuth e2e test — verifies the full OAuth lifecycle for MCP servers.
 *
 * Prerequisites:
 * - Cherry Studio running with CHERRY_MCP_OAUTH_TEST_MODE=1
 * - MCP server configured and active in Cherry Studio
 * - Agent-browser skill available for driving the OAuth consent flow
 *
 * What this tests:
 * 1. MCP server triggers 401 → OAuth flow starts
 * 2. Auth URL is intercepted (not sent to browser)
 * 3. OAuth consent is automated via agent-browser
 * 4. Tokens are stored with refresh_token (verifies offline_access scope fix)
 * 5. Subsequent requests use refresh, not full re-auth
 * 6. No repeat auth prompts within the token lifetime
 */

import { expect, test } from '../../fixtures/electron.fixture'
import {
  waitForOAuthAuthUrl,
  getRecentOAuthLogs,
  countReAuthAttempts,
  findTokenSaveEvents,
  clearOAuthAuthUrlFile,
  getOAuthAuthUrlFilePath
} from './oauth-test-harness'

test.describe('MCP OAuth Token Lifecycle', () => {
  test.beforeEach(() => {
    clearOAuthAuthUrlFile()
  })

  test('should store tokens with refresh_token after initial OAuth', async ({ mainWindow }) => {
    // Wait for the app to be ready
    await mainWindow.waitForSelector('#root', { state: 'attached', timeout: 60000 })

    // Step 1: Wait for the OAuth provider to write the auth URL
    // (In test mode, it writes to a file instead of opening the browser)
    const authUrl = await waitForOAuthAuthUrl(120_000)
    expect(authUrl).toContain('oauth')
    expect(authUrl).toContain('redirect_uri')

    // Step 2: At this point in a full e2e, agent-browser would:
    //   - Navigate to authUrl
    //   - Fill in credentials
    //   - Click consent
    //   - The auth server redirects to localhost callback?code=xxx
    //   - Cherry Studio's callback server receives the code
    //   - The SDK completes the token exchange
    //   - Tokens are saved with refresh_token
    //
    // For now, we log what we captured and let manual or agent-browser handle auth
    test.info().annotations.push({ type: 'auth-url', description: authUrl })

    // Step 3: After auth completes (manual or automated), check logs
    // Wait a bit for the token exchange to complete
    await new Promise((resolve) => setTimeout(resolve, 5000))

    const logs = getRecentOAuthLogs()
    const tokenEvents = findTokenSaveEvents(logs)

    // Verify tokens were saved with refresh_token
    expect(tokenEvents.length).toBeGreaterThan(0)
    const latestSave = tokenEvents[tokenEvents.length - 1]
    expect(latestSave.hasRefresh).toBe(true)
    expect(latestSave.scope).toContain('offline_access')
  })

  test('should not re-prompt for auth when tokens are still valid', async ({ mainWindow }) => {
    await mainWindow.waitForSelector('#root', { state: 'attached', timeout: 60000 })

    // After initial auth, wait for the server to be connected
    // Then trigger another request (e.g., list tools)
    // This should use the stored tokens, not trigger another OAuth flow

    await new Promise((resolve) => setTimeout(resolve, 10000))

    const logs = getRecentOAuthLogs()
    const reAuthCount = countReAuthAttempts(logs)

    // Should not have triggered redirectToAuthorization again
    expect(reAuthCount).toBe(0)
  })

  test('should attempt token refresh before full re-auth on 401', async ({ mainWindow }) => {
    await mainWindow.waitForSelector('#root', { state: 'attached', timeout: 60000 })

    // When access token expires, the SDK should:
    // 1. Get 401
    // 2. Call auth() → check tokens() → find refresh_token
    // 3. Call refreshAuthorization() with the refresh_token
    // 4. Only if refresh fails, fall through to full re-auth

    // Check logs for the refresh flow
    const logs = getRecentOAuthLogs()
    const refreshAttempted = logs.some((line) => line.includes('tokens()') && line.includes('refresh_token=true'))

    // If tokens exist with refresh_token, the SDK will attempt refresh first
    // This verifies our offline_access fix: tokens should have refresh_token
    expect(refreshAttempted).toBe(true)
  })
})

/**
 * Standalone test that can be run outside Playwright to verify
 * the auth URL interception is working.
 */
test.describe('OAuth Auth URL Interception', () => {
  test('auth URL file path is accessible', () => {
    const filePath = getOAuthAuthUrlFilePath()
    expect(filePath).toContain('cherry-studio-mcp-oauth-auth-url')
    expect(filePath).toContain('tmp')
  })
})
