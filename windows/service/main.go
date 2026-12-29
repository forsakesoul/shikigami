//go:build windows

// shikigami-service keeps on-call running on Windows. The Task Scheduler starts
// it at sign-in (src/platforms/lark/oncall-task.ts). It is a program of its own
// because Windows opens a console window for shikigami.exe, and because
// somebody has to start the receiver again when it ends: after an update, when
// it hangs, or after a crash.
//
// Built with -ldflags "-H windowsgui", so it has no window either.
package main

import (
	"encoding/json"
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"syscall"
	"time"
)

const createNoWindow = 0x08000000

// record is what `oncall install` wrote: ServiceRecord in oncall-task.ts.
type record struct {
	Program string `json:"program"`
	Home    string `json:"home"`
	Path    string `json:"path"`
}

func main() {
	if len(os.Args) != 2 {
		os.Exit(2)
	}
	pause := time.Duration(0)
	for {
		began := time.Now()
		if err := serve(os.Args[1]); os.IsNotExist(err) {
			return // on-call was removed
		}
		// The receiver ends itself when it should be started anew, and that
		// should be quick. One that ends at once is tried less and less often.
		if time.Since(began) > time.Minute || pause == 0 {
			pause = 2 * time.Second
		} else {
			pause = min(2*pause, 5*time.Minute)
		}
		time.Sleep(pause)
	}
}

// serve runs the receiver until it ends. The error is that of reading the
// record; what the receiver has to say goes to error.log.
func serve(path string) error {
	text, err := os.ReadFile(path)
	if err != nil {
		return err
	}
	var r record
	if err := json.Unmarshal(text, &r); err != nil {
		return err
	}
	name, flag := filepath.Join(filepath.Dir(path), "error.log"), os.O_APPEND
	if s, err := os.Stat(name); err == nil && s.Size() > 1<<20 {
		flag = os.O_TRUNC
	}
	log, err := os.OpenFile(name, os.O_CREATE|os.O_WRONLY|flag, 0o600)
	if err != nil {
		log = nil
	} else {
		defer log.Close()
	}
	// The PATH of now first: it knows what was installed since.
	c := exec.Command(r.Program, "lark", "oncall", "serve")
	c.Env = append(os.Environ(), "SHIKIGAMI_HOME="+r.Home, "PATH="+os.Getenv("PATH")+";"+r.Path)
	c.SysProcAttr = &syscall.SysProcAttr{HideWindow: true, CreationFlags: createNoWindow}
	if log != nil {
		c.Stderr = log
	}
	if err := c.Run(); err != nil && log != nil {
		fmt.Fprintln(log, time.Now().Format(time.RFC3339), err)
	}
	return nil
}
