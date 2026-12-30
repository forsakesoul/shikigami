export type Run = { id: string; title: string; project: string; state: string }
export type View = { id: string; state: string; paused: boolean; progress: string }
export type Action = 'pause' | 'continue' | 'detach'

declare module 'orca' {
  interface PluginRequests {
    'runs.list': { output: Run[] }
    'runs.attach': { input: { id: string }; output: boolean }
    'runs.control': { input: { id: string; action: Action }; output: boolean }
  }
  interface PluginPanelEvents {
    'runs.view': View
  }
}
