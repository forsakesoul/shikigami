import { defineCheck } from 'orca/testing'
export default defineCheck({
  empty: { requests: { 'runs.list': () => [] } },
  active: { requests: { 'runs.list': () => [{ id: '12345678', title: 'Check build', project: 'demo', state: 'running' }] } }
})
