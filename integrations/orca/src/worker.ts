import type { OrcaWorkerApi } from 'orca/worker'
import { execFile, spawn, type ChildProcessWithoutNullStreams } from 'node:child_process'
import { existsSync } from 'node:fs'
import { homedir } from 'node:os'
import { basename, join } from 'node:path'
import { createInterface } from 'node:readline'
import { promisify } from 'node:util'
import type { Run, View } from './protocol'

// Never resolve a program in the open repository or interpolate a task into a shell.
const home = homedir()
function binary() {
  const file = [join(home, '.local/bin'), '/opt/homebrew/bin', '/usr/local/bin', '/usr/bin']
    .map(dir => join(dir, 'shikigami')).find(path => existsSync(path))
  if (!file) throw Error('Shikigami CLI unavailable')
  return file
}
const options = { cwd: home, env: { ...process.env, SHIKIGAMI_NO_UPDATE_CHECK: '1' } }
const uuid = /^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/
const clean = (s: unknown) => typeof s === 'string' ? s.replace(/[\x00-\x09\x0b-\x1f]/g, '') : ''

export async function list(): Promise<Run[]> {
  const { stdout } = await promisify(execFile)(binary(), ['runs', '--active'], { ...options, timeout: 12000 })
  const rows = JSON.parse(stdout)
  // Older clients ignore --active and return history. Never show it as live.
  if (!Array.isArray(rows) || rows.some(r => !r || 'ended' in r || !uuid.test(r.id))) throw Error('Unsupported CLI')
  return rows.map(r => ({
    id: r.id, title: (clean(r.title) || clean(r.task) || r.id).slice(0, 160),
    project: basename(clean(r.project)), state: clean(r.state)
  }))
}

type Console = { id: string; panel: string; child: ChildProcessWithoutNullStreams }
let active: Console | undefined
export function deactivate() {
  if (active && !active.child.stdin.writableEnded) active.child.stdin.end('detach\n')
  active = undefined
}

export default function activate(orca: OrcaWorkerApi) {
  orca.panels.handle('runs.list', () => list())
  orca.panels.handle('runs.attach', async ({ id }, { panel, signal }) => {
    if (typeof id !== 'string' || !uuid.test(id) || !(await list()).some(r => r.id === id) || signal.aborted) return false
    // A panel may disappear before its cleanup request arrives. An explicit
    // takeover replaces that viewer, just as OCS replaces a terminal viewer.
    if (active) {
      orca.panels.post('runs.view', { id: active.id, state: 'detached', paused: false, progress: '' }, { panel: active.panel })
      deactivate()
    }
    const child = spawn(binary(), ['attend', id, '--here'], options)
    active = { id, panel: panel.id, child }
    const post = (view: View) => orca.panels.post('runs.view', view, { panel: panel.id })
    const finish = (failed: boolean) => {
      if (active?.child !== child) return
      active = undefined
      post({ id, state: failed ? 'error' : 'detached', paused: false, progress: '' })
    }
    child.stderr.resume()
    child.stdin.on('error', () => finish(true))
    child.on('error', () => finish(true))
    child.on('close', code => finish(code !== 0))
    createInterface({ input: child.stdout }).on('line', line => {
      if (active?.child !== child) return
      try {
        const row = JSON.parse(line)
        if (typeof row?.state === 'string' && typeof row.paused === 'boolean')
          post({ id, state: row.state, paused: row.paused, progress: clean(row.progress).slice(-2048) })
      } catch { /* OCS prints a command guide before the first JSON line. */ }
    })
    return true
  })
  orca.panels.handle('runs.control', ({ id, action }, { panel }) => {
    if (!active || active.panel !== panel.id || active.id !== id) return false
    if (active.child.stdin.writableEnded) return false
    if (action === 'detach') active.child.stdin.end('detach\n')
    else if (action === 'pause' || action === 'continue') active.child.stdin.write(action + '\n')
    else return false
    return true
  })
}
