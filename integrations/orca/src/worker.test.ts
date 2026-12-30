import { assert, mountWorker, test } from 'orca/testing'
import * as main from './worker'

test('refuses invalid IDs and controls without a viewer', async () => {
  const worker = await mountWorker(main)
  assert.equal(await worker.request('runs.attach', { id: '--help' }), false)
  assert.equal(await worker.request('runs.control', { id: 'other', action: 'pause' }), false)
  await worker.deactivate()
})
