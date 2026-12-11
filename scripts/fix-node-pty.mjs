// node-pty prebuilds can lose their execute bit on install, which makes
// pty.spawn fail with "posix_spawnp failed". Restore it (no-op on Windows).
import { chmodSync, existsSync, readdirSync } from 'node:fs'
import { join } from 'node:path'

if (process.platform !== 'win32') {
  const base = join('node_modules', 'node-pty', 'prebuilds')
  if (existsSync(base)) {
    for (const dir of readdirSync(base)) {
      const helper = join(base, dir, 'spawn-helper')
      if (existsSync(helper)) chmodSync(helper, 0o755)
    }
  }
}
