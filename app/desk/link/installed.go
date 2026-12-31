package link

import (
	"encoding/json"
	"errors"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"strings"
)

const plist = "Library/LaunchAgents/com.leeguooooo.shikigami.oncall.plist"

// Installed finds shikigami. An app started from the Finder has no PATH of the
// user's, so the login item of the service comes first: it names the program,
// the directory and the PATH that the service itself runs with.
func Installed() (Command, error) {
	home, err := os.UserHomeDir()
	if err != nil {
		return Command{}, err
	}
	places := []string{filepath.Join(home, ".local/bin"), "/opt/homebrew/bin", "/usr/local/bin"}
	if runtime.GOOS == "windows" {
		places = places[:1]
	}
	path := strings.Join(append([]string{os.Getenv("PATH")}, places...), string(os.PathListSeparator))
	// For working on shikigami itself.
	if own := os.Getenv("SHIKIGAMI_BIN"); own != "" {
		return Command{Args: []string{own}, Env: env("PATH", path)}, nil
	}
	if b, err := exec.Command("/usr/bin/plutil", "-convert", "json", "-o", "-", filepath.Join(home, plist)).Output(); err == nil {
		if how, ok := fromItem(b, path, home); ok {
			return how, nil
		}
	}
	for _, dir := range places {
		if f, err := exec.LookPath(filepath.Join(dir, "shikigami")); err == nil {
			return Command{Args: []string{f}, Dir: home, Env: env("PATH", path)}, nil
		}
	}
	// On Windows an app has the user's PATH, which the installer adds to.
	if f, err := exec.LookPath("shikigami"); err == nil && runtime.GOOS == "windows" {
		return Command{Args: []string{f}, Dir: home, Env: env("PATH", path)}, nil
	}
	return Command{}, errors.New("shikigami is not installed")
}

func fromItem(b []byte, path, home string) (Command, bool) {
	var item struct {
		ProgramArguments     []string
		WorkingDirectory     string
		EnvironmentVariables map[string]string
	}
	if json.Unmarshal(b, &item) != nil {
		return Command{}, false
	}
	var args []string
	for _, a := range item.ProgramArguments {
		if a == "lark" {
			break
		}
		args = append(args, a)
	}
	if len(args) == 0 {
		return Command{}, false
	}
	if _, err := os.Stat(args[0]); err != nil {
		return Command{}, false
	}
	set := []string{"PATH", path}
	if p := item.EnvironmentVariables["PATH"]; p != "" {
		set[1] = p + ":" + path
	}
	// Set by hand, as for trying things out, it wins.
	if h := item.EnvironmentVariables["SHIKIGAMI_HOME"]; h != "" && os.Getenv("SHIKIGAMI_HOME") == "" {
		set = append(set, "SHIKIGAMI_HOME", h)
	}
	dir := item.WorkingDirectory
	if asksFirst(dir, home) {
		dir = home
	} else if s, err := os.Stat(dir); err != nil || !s.IsDir() {
		dir = ""
	}
	return Command{Args: args, Dir: dir, Env: env(set...)}, true
}

// asksFirst tells whether macOS asks the user before a program may look into
// this directory. Not even its existence is checked there.
func asksFirst(dir, home string) bool {
	if runtime.GOOS != "darwin" {
		return false
	}
	for _, d := range []string{"Documents", "Desktop", "Downloads"} {
		if strings.HasPrefix(strings.ToLower(dir+"/"), strings.ToLower(filepath.Join(home, d)+"/")) {
			return true
		}
	}
	return false
}

// env is this process's environment with some of it replaced.
func env(set ...string) []string {
	out := os.Environ()
	for i := 0; i < len(set); i += 2 {
		out = append(out, set[i]+"="+set[i+1]) // the last one counts
	}
	return out
}
