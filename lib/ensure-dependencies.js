import { createRequire } from 'node:module'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const root = new URL('../', import.meta.url)
const require = createRequire(new URL('package.json', root))

// Hosting panels may launch `node index.js` without installing packages first.
export function ensureDependencies() {
  const missing = ['yargs', 'cfonts'].filter(name => {
    try {
      require.resolve(name)
      return false
    } catch (error) {
      if (error.code !== 'MODULE_NOT_FOUND') throw error
      return true
    }
  })
  if (!missing.length) return

  console.log(`[Dependencies] Missing ${missing.join(', ')}; running npm install...`)
  const result = spawnSync('npm', ['install'], {
    cwd: fileURLToPath(root),
    stdio: 'inherit'
  })
  if (result.error || result.status !== 0) {
    throw new Error('Dependency installation failed. Run npm install in the bot directory and check its error output.', { cause: result.error })
  }
  for (const name of missing) require.resolve(name)
}
