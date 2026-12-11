import { existsSync, statSync } from 'node:fs'
import { join } from 'node:path'

/**
 * Turn a saved working directory into one a PTY can start in: expands a leading `~`,
 * and falls back to the home directory if the path is empty or no longer a directory.
 */
export function resolveCwd(cwd: string | undefined, home: string): string {
  if (!cwd || !cwd.trim()) return home
  let path = cwd.trim()
  if (path === '~') path = home
  else if (path.startsWith('~/')) path = join(home, path.slice(2))
  try {
    return existsSync(path) && statSync(path).isDirectory() ? path : home
  } catch {
    return home
  }
}
