package main

import (
	"errors"
	"log"
	"os"
	"os/exec"
	"os/signal"
	"syscall"

	"github.com/leeguooooo/shikigami/app/desk/link"
)

// onCallFlag starts the on-call service instead of the app.
//
// macOS counts what a program and its helpers read as the reading of whoever
// started them. The login item starts on-call through the app, so that one
// permission given to the app lasts, whichever version of the command runs. The
// app stays its parent, as becoming the command would make it the command.
//
// It takes no program to run: only the installed command, with these words.
const onCallFlag = "-oncall"

func runOnCall() int {
	how, err := link.Installed()
	if err != nil {
		log.Println("on-call:", err)
		return 1
	}
	return runAsParent(how, "lark", "oncall", "serve")
}

func runAsParent(how link.Command, args ...string) int {
	cmd := exec.Command(how.Args[0], append(how.Args[1:len(how.Args):len(how.Args)], args...)...)
	cmd.Dir, cmd.Env = how.Dir, how.Env
	cmd.Stdout, cmd.Stderr = os.Stdout, os.Stderr
	ends := make(chan os.Signal, 4)
	signal.Notify(ends, syscall.SIGTERM, syscall.SIGINT, syscall.SIGHUP)
	if err := cmd.Start(); err != nil {
		log.Println("on-call:", err)
		return 1
	}
	go func() {
		for s := range ends {
			_ = cmd.Process.Signal(s)
		}
	}()
	err := cmd.Wait()
	var exit *exec.ExitError
	switch {
	case err == nil:
		return 0
	case errors.As(err, &exit) && exit.ExitCode() >= 0:
		return exit.ExitCode()
	}
	return 1
}
