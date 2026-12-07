import { spawn } from 'node:child_process'

const commands = [
  { cwd: new URL('../apps/api/', import.meta.url), args: ['--disable-warning=ExperimentalWarning', '--experimental-transform-types', '--watch', '--env-file-if-exists=.env', 'src/server.ts'] },
  { cwd: new URL('../', import.meta.url), args: ['node_modules/vite/bin/vite.js', '--configLoader', 'native'] },
]
const started = commands.map(({ cwd, args }) => spawn(process.execPath, args, { cwd, stdio: 'inherit', windowsHide: true }))
let stopping = false

function stop(code = 0) {
  if (stopping) return
  stopping = true
  process.exitCode = code
  for (const child of started) if (child.exitCode === null) child.kill()
}

for (const child of started) {
  child.on('error', (error) => { console.error(error.message); stop(1) })
  child.on('exit', (code) => stop(code || 0))
}
process.on('SIGINT', () => stop())
process.on('SIGTERM', () => stop())
