import { atom, Badge, Button, env, Heading, plugin, read, Row, set, Stack, Text, type PanelContext } from 'orca'
import type { Action, Run, View } from './protocol'

const runs = atom<Run[]>([])
const view = atom<View | null>(null)
const busy = atom(false)
const error = atom(false)
const labels = {
  en: ['Active tasks', 'Refresh', 'No active tasks', 'Take over', 'Pause', 'Continue', 'Detach', 'Check the Shikigami CLI and worker configuration.', 'Connecting…', 'Pause requested', 'Replaces the current viewer. Detaching leaves the task running.'],
  zh: ['运行中的任务', '刷新', '暂无运行中的任务', '接管', '暂停', '继续', '退出接管', '请检查式神 CLI 和任务执行配置。', '连接中…', '已请求暂停', '接管会替换当前控制台。退出后任务继续运行。'],
  ja: ['実行中のタスク', '更新', '実行中のタスクはありません', '引き継ぐ', '一時停止', '再開', '切断', '式神 CLI とワーカーの設定を確認してください。', '接続中…', '一時停止を要求しました', '現在のコンソールを切り替えます。切断してもタスクは続きます。'],
  es: ['Tareas activas', 'Actualizar', 'Sin tareas activas', 'Tomar control', 'Pausar', 'Continuar', 'Desconectar', 'Revisa la CLI de Shikigami y el proceso de ejecución.', 'Conectando…', 'Pausa solicitada', 'Reemplaza la consola actual. Al desconectar, la tarea continúa.']
}

async function refresh() {
  set(busy, true)
  set(error, false)
  try { set(runs, await plugin.request('runs.list', undefined, { timeoutMs: 15000 })) }
  catch { set(runs, []); set(error, true) }
  finally { set(busy, false) }
}
async function attach(id: string) {
  set(error, false)
  set(view, { id, state: 'connecting', paused: false, progress: '' })
  try { if (await plugin.request('runs.attach', { id }, { timeoutMs: 15000 })) return } catch {}
  set(view, null)
  set(error, true)
}
async function control(id: string, action: Action) {
  try { if (await plugin.request('runs.control', { id, action })) return } catch {}
  set(error, true)
}

export function setup(ctx: PanelContext) {
  ctx.subscriptions.push(plugin.on('runs.view', next => {
    if (next.id !== read(view)?.id) return
    if (next.state === 'detached' || next.state === 'error') {
      set(view, null)
      if (next.state === 'error') set(error, true)
      else void refresh()
    } else set(view, next)
  }))
  void refresh()
  return () => {
    const current = read(view)
    if (current) void control(current.id, 'detach')
  }
}

export default function Panel() {
  const [title, reload, empty, take, pause, resume, detach, failed, connecting, paused, hint] =
    labels[env.locale.split('-')[0] as keyof typeof labels] ?? labels.en
  const items = read(runs), current = read(view)
  return <Stack gap="md">
    <Row justify="between">
      <Heading>{title}</Heading>
      <Button variant="ghost" size="sm" disabled={read(busy) || !!current} onPress={refresh}>{reload}</Button>
    </Row>
    {read(error) && <Text tone="danger">{failed}</Text>}
    {read(busy) && <Text muted>{connecting}</Text>}
    {!read(error) && !read(busy) && !items.length && <Text muted>{empty}</Text>}
    {!!items.length && <Text muted size="xs">{hint}</Text>}
    {items.filter(r => !current || r.id === current.id).map(r => <Stack key={r.id} gap="xs">
      <Text weight="semibold">{r.title}</Text>
      <Text muted size="xs">{[r.project, r.id.slice(0, 8)].filter(Boolean).join(' · ')}</Text>
      {current ? <Stack gap="sm">
        <Badge tone={current.paused ? 'warning' : 'accent'}>{current.paused ? paused : current.state === 'connecting' ? connecting : current.state}</Badge>
        {current.progress && <Text size="sm">{current.progress}</Text>}
        <Row>
          <Button disabled={current.state === 'connecting'} onPress={() => control(r.id, current.paused ? 'continue' : 'pause')}>{current.paused ? resume : pause}</Button>
          <Button variant="outline" disabled={current.state === 'connecting'} onPress={() => control(r.id, 'detach')}>{detach}</Button>
        </Row>
      </Stack> : <Row justify="between">
        <Badge>{r.state}</Badge>
        <Button size="sm" onPress={() => attach(r.id)}>{take}</Button>
      </Row>}
    </Stack>)}
  </Stack>
}
