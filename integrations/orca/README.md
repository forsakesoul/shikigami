# Shikigami for Orca · 式神

在 Orca 侧栏里查看这台电脑上式神正在执行的任务。点「接管」才会替换原有控制台。可以看最近的输出、暂停、继续或退出接管。退出会解除暂停，任务继续运行。要切换任务，先退出接管，再选另一个。

需要 Orca 1.4.246 或更新版本，以及支持下列命令的式神 CLI 和配套的任务 worker。只配置了聊天值班时没有任务控制台。插件显示当前式神配置下的所有活动任务，项目名会显示在标题下。切换工作区后仍然能看到同一批任务。

## Install from a checkout / 从源码目录安装

Run from the repository root. Use the CLI and [worker](../../scripts/worker.ts) from the same revision. Verify that the first command lists only active runs. Older CLIs ignore the flag and include an `ended` field.

```sh
shikigami runs --active
orca plugin inspect ./integrations/orca --json
orca plugin install ./integrations/orca
```

检查 Orca 展示的权限和指纹，确认后按提示安装。在侧栏打开 Shikigami。更新插件时重新核对代码和权限。

Orca runs this **trusted worker** as your user. It can access local files and processes. It requests no extra Orca capabilities. It looks for `shikigami` in `~/.local/bin`, `/opt/homebrew/bin`, `/usr/local/bin` and `/usr/bin`, in that order. The worker needs a working CLI environment, including Bun on PATH for the bundled worker script.

## Use

Open Shikigami in the sidebar. Refresh lists active tasks across the configured local account. **Take over** replaces the current OCS viewer for that run. The panel shows recent output, with pause, continue and detach controls. Detaching clears a pause and leaves the task running. One panel controls one run at a time. Use `shikigami background RUN_ID` to release a viewer if the panel becomes unavailable. Host approvals stay in their original app.

## Local client interface

- `shikigami runs --active` returns a JSON array with `id`, `task`, `state`, `started`, `project` and `title`. Project and title may be null.
- Spawn `shikigami attend RUN_ID --here` with pipes. Keep stdin open. Skip the OCS help line and read newline-separated JSON snapshots with `state`, `paused`, `progress` and `reply`. Output may contain private task data. Send `pause`, `continue` or `detach` on its own line. Wait for the next snapshot or exit. A pause request does not prove the process has stopped.
- Only take over on explicit user action. A different viewer can replace yours. On exit refresh the list instead of automatically reconnecting.

## Verify

```sh
orca plugin validate ./integrations/orca --json
orca plugin test ./integrations/orca --json
orca plugin check ./integrations/orca --json
```

The Orca tests use its own module loader and mock host. The root Bun suite tests the CLI and worker separately.
