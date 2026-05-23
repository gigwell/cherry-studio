/**
 * Test harness for MCP OAuth e2e testing.
 *
 * Flow:
 * 1. Start Cherry Studio with CHERRY_MCP_OAUTH_TEST_MODE=1
 * 2. Provider writes auth URLs to a temp file instead of calling open()/Safari
 * 3. This harness polls the file, gets the auth URL
 * 4. Pass auth URL to agent-browser → automate login/consent
 * 5. Auth server redirects to localhost callback → Cherry Studio receives code
 * 6. Check logs for token state
 */

import * as fs from 'fs'
import * as os from 'node:os'
import * as path from 'path'

const OAUTH_AUTH_URL_FILE = path.join(os.tmpdir(), 'cherry-studio-mcp-oauth-auth-url.txt')
const POLL_INTERVAL_MS = 500
const DEFAULT_TIMEOUT_MS = 60_000

/**
 * Wait for the OAuth provider to write an auth URL to the temp file.
 * This replaces the manual step of watching for a browser tab to open.
 *
 * Use this when CHERRY_MCP_OAUTH_TEST_MODE=1 is set on the Cherry Studio process.
 * The provider will write the authorization URL to a known temp file
 * instead of calling open() to spawn a browser.
 */
export async function waitForOAuthAuthUrl(timeoutMs = DEFAULT_TIMEOUT_MS): Promise<string> {
  const start = Date.now()

  while (Date.now() - start < timeoutMs) {
    if (fs.existsSync(OAUTH_AUTH_URL_FILE)) {
      const url = fs.readFileSync(OAUTH_AUTH_URL_FILE, 'utf-8').trim()
      if (url) {
        // Clean up the file so we can detect subsequent auth requests
        fs.unlinkSync(OAUTH_AUTH_URL_FILE)
        return url
      }
    }
    await new Promise((resolve) => setTimeout(resolve, POLL_INTERVAL_MS))
  }

  throw new Error(
    `Timed out waiting for OAuth auth URL file at ${OAUTH_AUTH_URL_FILE} after ${timeoutMs}ms. ` +
      'Make sure CHERRY_MCP_OAUTH_TEST_MODE=1 is set on the Cherry Studio process.'
  )
}

/**
 * Check if an auth URL file exists (non-blocking).
 * Returns the URL if found, undefined otherwise.
 * Does NOT delete the file — call clearOAuthAuthUrlFile() manually.
 */
export function checkForOAuthAuthUrl(): string | undefined {
  if (fs.existsSync(OAUTH_AUTH_URL_FILE)) {
    const url = fs.readFileSync(OAUTH_AUTH_URL_FILE, 'utf-8').trim()
    if (url) {
      return url
    }
  }
  return undefined
}

/**
 * Clear the auth URL temp file.
 */
export function clearOAuthAuthUrlFile(): void {
  if (fs.existsSync(OAUTH_AUTH_URL_FILE)) {
    fs.unlinkSync(OAUTH_AUTH_URL_FILE)
  }
}

/**
 * Get the path to the auth URL temp file (useful for test logging).
 */
export function getOAuthAuthUrlFilePath(): string {
  return OAUTH_AUTH_URL_FILE
}

/**
 * Get the Cherry Studio log directory path.
 * Logs are where the diagnostic output from provider.ts will appear.
 */
export function getLogDir(): string {
  const isDev = process.env.NODE_ENV === 'development'
  const appName = isDev ? 'CherryStudioDev' : 'CherryStudio'
  return path.join(os.homedir(), 'Library', 'Application Support', appName, 'logs')
}

/**
 * Read the most recent log file, filtering for OAuth-related lines.
 */
export function getRecentOAuthLogs(maxLines = 100): string[] {
  const logDir = getLogDir()
  if (!fs.existsSync(logDir)) {
    return [`Log directory not found: ${logDir}`]
  }

  const logFiles = fs
    .readdirSync(logDir)
    .filter((f) => f.startsWith('app.') && f.endsWith('.log'))
    .sort()
    .reverse()

  if (logFiles.length === 0) {
    return ['No log files found']
  }

  const latestLog = path.join(logDir, logFiles[0])
  const content = fs.readFileSync(latestLog, 'utf-8')
  const lines = content
    .split('\n')
    .filter(
      (line) =>
        line.includes('MCP:OAuth') || line.includes('OAuthClientProvider') || line.includes('invalidateCredentials')
    )

  return lines.slice(-maxLines)
}

/**
 * Count how many times redirectToAuthorization was called
 * by scanning logs for the specific message.
 */
export function countReAuthAttempts(logs: string[]): number {
  return logs.filter((line) => line.includes('redirectToAuthorization()')).length
}

/**
 * Check if tokens were stored with a refresh_token
 * by scanning logs for the saveTokens message.
 */
export function findTokenSaveEvents(logs: string[]): { hasRefresh: boolean; scope: string }[] {
  const results: { hasRefresh: boolean; scope: string }[] = []
  for (const line of logs) {
    if (line.includes('saveTokens(')) {
      const hasRefresh = line.includes('refresh_token=present')
      const scopeMatch = line.match(/scope=([^\s,)]+)/)
      results.push({ hasRefresh, scope: scopeMatch?.[1] ?? 'unknown' })
    }
  }
  return results
}
