// The phone's side of Shikigami: the switches of on-call on the Mac that it is
// paired with. It keeps the key to that Mac, and the daily reports it looked at
// last, locked with a key of its own.
//
//	go tool mygo dev -platform ios ./phone
package main

import (
	"context"
	"errors"
	"io"
	"log"
	"os"
	"path/filepath"
	"runtime"
	"time"

	"github.com/egoist/mygo"
	"github.com/egoist/mygo/i18n"
	"github.com/egoist/mygo/plugins/background"
	"github.com/egoist/mygo/plugins/camera"
	"github.com/egoist/mygo/plugins/preferences"
	s "github.com/egoist/mygo/style"
	"github.com/egoist/mygo/ui"

	"github.com/leeguooooo/shikigami/app/desk"
	"github.com/leeguooooo/shikigami/app/desk/demo"
	"github.com/leeguooooo/shikigami/app/desk/link"
	"github.com/leeguooooo/shikigami/app/keep"
	_ "github.com/leeguooooo/shikigami/app/locales"
	"github.com/leeguooooo/shikigami/app/pair"
	"github.com/leeguooooo/shikigami/app/phone/island"
	"github.com/leeguooooo/shikigami/app/phone/seal"
	"github.com/leeguooooo/shikigami/app/phone/voice"
	"github.com/leeguooooo/shikigami/app/view"
	"github.com/leeguooooo/shikigami/app/words"
)

// scan shows what the camera sees, and tells of every code in it. A test build
// replaces it.
var scan = func(win *mygo.Window, found func(string)) (show, stop func(), err error) {
	cam, err := camera.New(win, camera.Options{OnCode: func(c camera.Code) { found(c.Text) }})
	if err != nil {
		return nil, nil, err
	}
	return func() { ui.WebView(cam).Style(s.Width(s.Fill), s.Height(s.Fill)) }, cam.Destroy, nil
}

// hear is the microphone. A test build may replace it.
var hear = voice.New

func main() {
	view.ForPhone()
	mygo.App.SetLanguages(words.Tags...)
	t := words.For(mygo.App.Locale())
	mygo.App.SetName(t.AppName)

	mac := pair.NewMac(keep.Secret("mac"))
	client := link.New()
	client.Dial = func(ctx context.Context) (io.ReadWriteCloser, error) {
		c, err := mac.Dial(ctx)
		switch {
		case errors.Is(err, pair.ErrUnpaired):
			return nil, desk.Unpaired
		case errors.Is(err, pair.ErrVersion):
			return nil, desk.AppOld
		}
		return c, err
	}
	if key := seal.Key(); key != nil {
		client.Signer = key
	}
	client.Speak(i18n.Base(t.Locale))
	var svc desk.Service = client
	made := os.Getenv("SHIKIGAMI_DEMO") // a scene, for pictures in the simulator
	if made != "" {
		svc = demo.New(demo.Scene(made), t.Locale)
	}
	m := view.NewModel(svc, t, mygo.RunOnMain)
	m.Demo = made != ""
	if dir, err := mygo.App.Path(mygo.PathUserData); err == nil {
		if made == "" {
			client.Log = &link.Log{Path: filepath.Join(dir, "app.log")}
			m.Wrong = client.Log.App
		}
		m.Kept = &keep.Days{Path: filepath.Join(dir, "days"), Key: keep.Secret("days")}
		m.KeptWaits = &keep.Waits{Path: filepath.Join(dir, "waits"), Key: keep.Secret("waits")}
		m.KeptTalk = &keep.Talk{Path: filepath.Join(dir, "talk"), Key: keep.Secret("talk")}
	}
	if !m.Demo {
		var list bool
		preferences.Get("memory-as-list", &list)
		if list {
			m.MemoryList.Set(1)
		}
		m.KeepMemoryList = func(list bool) {
			if err := preferences.Set("memory-as-list", list); err != nil {
				m.Wrong(err)
			}
		}
	}
	m.Ear = hear()
	var aloud struct {
		Voice string
		Apple bool // the sound may go to Apple
	}
	preferences.Get("aloud", &aloud)
	m.SetAloud(aloud.Voice, aloud.Apple)
	m.KeepAloud = func(voice string, apple bool) {
		aloud.Voice, aloud.Apple = voice, apple
		if err := preferences.Set("aloud", aloud); err != nil {
			m.Wrong(err)
		}
	}
	m.AppVersion = mygo.App.Version()
	m.Language.Set(mygo.App.ChosenLocale())
	m.Choose = mygo.App.SetLocale
	var tried *demo.Service // on the main thread
	mygo.App.OnLocaleChanged(func(string) {
		t := words.For(mygo.App.Locale())
		client.Speak(i18n.Base(t.Locale))
		if tried != nil {
			tried.Speak(t.Locale)
		}
		m.Speak(t)
	})
	// A link from a mail, a chat or the camera. It may also be what starts the app.
	mygo.App.OnOpenURL(m.Invite)
	// Every now and then iOS lets the app look while nobody has it open, so that
	// the number in the Dynamic Island is not of this morning.
	background.Handle("look", func(ctx context.Context) error {
		if _, paired := mac.Name(); !paired {
			return nil
		}
		heard := make(chan struct{}, 1)
		defer client.Watch(func() {
			select {
			case heard <- struct{}{}:
			default:
			}
		})()
		mac.Wake()
		client.Wake()
		ctx, cancel := context.WithTimeout(ctx, 20*time.Second)
		defer cancel()
		select {
		case <-heard:
			time.Sleep(2 * time.Second) // for the view and the island to have it
			// Android starts the app without its window, so nothing there tells.
			if runtime.GOOS == "android" {
				return tell(ctx, m)
			}
		case <-ctx.Done():
		}
		return nil
	})
	mygo.App.WhenReady(func() {
		if made == "" {
			go func() {
				if err := background.Schedule(context.Background(), "look", background.Options{Every: 15 * time.Minute}); err != nil {
					log.Println("background:", err) // the simulator has none
				}
			}()
		}
		var win *mygo.Window
		remote := view.Remote{
			Pair: func(ctx context.Context, link string, code func(string)) error {
				return mac.Pair(ctx, link, device(), code)
			},
			Forget:  mac.Forget,
			Changed: func() { client.Wake(); m.Reload() },
			Mac:     func() string { name, _ := mac.Name(); return name },
			Try: func() desk.Service {
				tried = demo.New(demo.Normal, m.T.Locale)
				return tried
			},
			Scan: func(found func(string)) (show, stop func(), err error) { return scan(win, found) },
		}
		m.Picture = func() ([]byte, error) { return win.CapturePage() }
		win = mygo.NewWindow(mygo.WindowOptions{Title: t.AppName, Width: 390, Height: 844, Content: ui.View(func() {
			m.Phone(remote)
			type now struct {
				w     view.Waiting
				title string
				ok    bool
			}
			ui.WatchFunc(func() now {
				w, ok := m.Waiting()
				return now{w, m.WaitingTitle(len(w.IDs)), ok}
			}, func(x, _ now) {
				if !x.ok {
					return
				}
				go func() {
					ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
					defer cancel()
					if err := island.Show(ctx, x.title, x.w); err != nil {
						log.Println("island:", err)
					}
				}()
			}, func(a, b now) bool { return a.ok == b.ok && a.title == b.title && a.w.Equal(b.w) })
			ui.Watch(m.Appearance.Get, func(v, _ int) {
				mygo.Theme.SetSource([]mygo.ThemeSource{mygo.ThemeSystem, mygo.ThemeLight, mygo.ThemeDark}[v])
			})
		})})
		if made == "" {
			client.Start()
		}
		m.Start()
	})
	mygo.Power.OnResume(func() {
		m.Tick()
		mac.Wake()
		client.Wake()
	})
	if err := mygo.App.Run(); err != nil {
		log.Fatal(err)
	}
}

// tell says outside of the app what waits for the user.
func tell(ctx context.Context, m *view.Model) error {
	var show func() error
	done := make(chan struct{})
	mygo.RunOnMain(func() {
		defer close(done)
		if w, ok := m.Waiting(); ok {
			title := m.WaitingTitle(len(w.IDs))
			show = func() error { return island.Show(ctx, title, w) }
		}
	})
	<-done
	if show == nil {
		return nil
	}
	return show()
}

// device is what the Mac calls this phone. The system no longer tells apps the
// name that its owner gave it.
func device() string {
	if runtime.GOOS == "android" {
		return "Android"
	}
	return "iPhone"
}
