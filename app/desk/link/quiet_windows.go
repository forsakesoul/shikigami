package link

import (
	"os/exec"
	"syscall"
)

// quietly keeps Windows from opening a console for a program that this app,
// which has none, starts.
func quietly(cmd *exec.Cmd) {
	const createNoWindow = 0x08000000
	cmd.SysProcAttr = &syscall.SysProcAttr{HideWindow: true, CreationFlags: createNoWindow}
}
