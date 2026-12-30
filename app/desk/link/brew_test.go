package link

import (
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"slices"
	"strings"
	"testing"
	"time"
)

func TestBrew(t *testing.T) {
	if runtime.GOOS == "windows" {
		t.Skip("no Homebrew there")
	}
	was := prefixes
	t.Cleanup(func() { prefixes = was })
	root := t.TempDir()
	prefixes = []string{filepath.Join(root, "none"), filepath.Join(root, "brew")}
	put := func(path string) string {
		path = filepath.Join(root, path)
		if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(path, []byte("#!/bin/sh\n"), 0o755); err != nil {
			t.Fatal(err)
		}
		return path
	}
	own := put("home/.local/bin/shikigami")
	c := &Client{Locate: func() (Command, error) { return Command{Args: []string{own}}, nil }}
	if c.CanBrew() || brewPrefix() != "" {
		t.Error("there is no Homebrew yet")
	}
	put("brew/bin/brew")
	p := brewPrefix()
	if p != prefixes[1] || !c.CanBrew() || fromBrew(p) || fromBrew("") {
		t.Error(p, c.CanBrew(), fromBrew(p))
	}
	put("brew/Caskroom/shikigami-app/1.0.0/x")
	if !fromBrew(p) {
		t.Error("the app came from Homebrew")
	}
	if cmd := brew(t.Context(), p, "install"); !slices.Equal(cmd.Args[1:], []string{"install", "--formula", formula}) {
		t.Error(cmd.Args)
	}
	// Moved: the old place is a link to Homebrew's program.
	keg := put("brew/Cellar/shikigami/0.83.0/bin/shikigami")
	if err := os.Remove(own); err != nil {
		t.Fatal(err)
	}
	if err := os.Symlink(keg, own); err != nil {
		t.Fatal(err)
	}
	if c.CanBrew() {
		t.Error("Homebrew looks after it already")
	}
}

// Where Homebrew stands still or fails, the installer puts shikigami there, and
// nothing of Homebrew's try is left. Where it works, there is no second one.
func TestBrewStandsStill(t *testing.T) {
	if runtime.GOOS == "windows" {
		t.Skip("no Homebrew there")
	}
	places, script, soon := prefixes, installer, brewInstalls
	t.Cleanup(func() { prefixes, installer, brewInstalls = places, script, soon })
	for name, x := range map[string]struct {
		does   string // for brew install
		script bool   // the installer ran
		keg    bool   // Cellar/shikigami is there
	}{
		"hangs": {`mkdir -p "$C/0.9.0/bin"; /bin/sh -c 'echo $$ > "$0/child"; exec sleep 300' "$R" & wait`, true, false},
		"fails": {`mkdir -p "$C/0.9.0/bin"; exit 1`, true, false},
		"works": {`mkdir -p "$C/0.9.0"; echo {} > "$C/0.9.0/INSTALL_RECEIPT.json"`, false, true},
	} {
		t.Run(name, func(t *testing.T) {
			root := t.TempDir()
			prefixes, brewInstalls = []string{root}, 20*time.Second
			if name == "hangs" {
				brewInstalls = 2 * time.Second
			}
			installer = `echo ran > "` + root + `/ran"`
			for _, d := range []string{"bin", "Caskroom/shikigami-app"} {
				if err := os.MkdirAll(filepath.Join(root, d), 0o755); err != nil {
					t.Fatal(err)
				}
			}
			sh := "#!/bin/sh\nexport R=\"" + root + "\" C=\"" + root + "/Cellar/shikigami\"\necho $1 >> \"$R/calls\"\n[ $1 = install ] || exit 0\n" + x.does + "\n"
			if err := os.WriteFile(filepath.Join(root, "bin/brew"), []byte(sh), 0o755); err != nil {
				t.Fatal(err)
			}
			if err := fetch(t.Context()); err != nil {
				t.Fatal(err)
			}
			_, ran := os.Stat(filepath.Join(root, "ran"))
			_, keg := os.Stat(filepath.Join(root, "Cellar/shikigami"))
			calls, _ := os.ReadFile(filepath.Join(root, "calls"))
			if (ran == nil) != x.script || (keg == nil) != x.keg || string(calls) != "fetch\ninstall\n" {
				t.Error(ran, keg, string(calls))
			}
			if id, err := os.ReadFile(filepath.Join(root, "child")); err == nil {
				if out, _ := exec.Command("/bin/ps", "-o", "stat=", "-p", strings.TrimSpace(string(id))).Output(); len(out) > 0 && !strings.HasPrefix(string(out), "Z") {
					t.Error("what Homebrew started still runs")
				}
			} else if name == "hangs" {
				t.Error(err)
			}
		})
	}
}
