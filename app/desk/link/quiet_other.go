//go:build !windows

package link

import "os/exec"

func quietly(*exec.Cmd) {}
