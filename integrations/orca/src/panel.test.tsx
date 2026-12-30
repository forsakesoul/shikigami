import { assert, mockHost, mount, test } from 'orca/testing'
import * as panel from './panel'

test('only takes over on request and waits for OCS to acknowledge pause', async () => {
  const id = '12345678'
  const actions: string[] = []
  const host = mockHost({ requests: {
    'runs.list': () => [{ id, title: 'Build', project: 'demo', state: 'running' }],
    'runs.attach': input => { actions.push(input.id); return true },
    'runs.control': input => { actions.push(input.action); return true }
  } })
  const view = await mount(panel, { host })
  assert.deepEqual(actions, [])
  await view.press({ text: 'Take over' })
  const event = { id, state: 'running', progress: 'Step 1', paused: false }
  await view.post('runs.view', event)
  await view.press({ text: 'Pause' })
  await view.post('runs.view', { ...event, paused: true })
  await view.press({ text: 'Continue' })
  await view.press({ text: 'Detach' })
  await view.post('runs.view', { ...event, state: 'detached' })
  assert.deepEqual(actions, [id, 'pause', 'continue', 'detach'])
  assert.deepEqual(view.errors, [])
  assert.deepEqual(view.refusals, [])
  await view.unmount()
})
