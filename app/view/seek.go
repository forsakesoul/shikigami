package view

import (
	"context"
	"errors"
	"fmt"
	"slices"
	"strings"

	s "github.com/egoist/mygo/style"
	"github.com/egoist/mygo/ui"

	"github.com/leeguooooo/shikigami/app/desk"
)

// someMany is as many people as a field lists at once.
const someMany = 40

// folk are people to choose from by name: those the user knows, and after them
// whoever the apps found meanwhile.
type folk struct {
	names []string
	keys  map[string]string // of a name
	named map[string]string // of a key
	about map[string]string // of a name: the department
	grown *ui.Signal[int]
}

func (m *Model) folk(which func(desk.Contact) bool) *folk {
	f := &folk{nil, map[string]string{}, map[string]string{}, map[string]string{}, ui.NewSignal(0).OwnedWrite()}
	for _, c := range ui.Untrack(m.snap.Get).Contacts {
		if !c.Me && which(c) {
			key := keyOf(c)
			team := ui.Untrack(func() desk.Side { return m.owner(key).Side(key) }).Of("team").Text
			f.add(key, c.Name, team, m.appName(c.App))
		}
	}
	return f
}

// add names somebody. Two of one name are told apart by what else is known.
func (f *folk) add(key, name, team, app string) string {
	if old := f.named[key]; old != "" {
		if f.about[old] == "" {
			f.about[old] = team
		}
		return old
	}
	label := name
	for _, more := range []string{team, app} {
		if f.keys[label] != "" && more != "" {
			label = name + " (" + more + ")"
		}
	}
	for i := 2; f.keys[label] != ""; i++ {
		label = fmt.Sprintf("%s %d", name, i)
	}
	f.names, f.keys[label], f.named[key], f.about[label] = append(f.names, label), key, label, team
	f.grown.Update(func(n int) int { return n + 1 })
	return label
}

// key is who has that name in the field, "" for nobody. It follows who is found.
func (f *folk) key(name string) string {
	f.grown.Get()
	return f.keys[name]
}

// sought is what the apps answered to a name.
type sought struct {
	query string
	found []desk.Found           // also by another name
	in    map[desk.App]string    // as in desk.Folk
	lacks map[desk.App]desk.Folk // those that could not be asked
	left  int                    // that have not answered
}

func (x sought) has(key string) bool {
	return slices.ContainsFunc(x.found, func(p desk.Found) bool { return p.Key == key })
}

// lookFor asks the apps for people by a name as it is typed, but not where skip
// says so. each gets whoever is found.
func (m *Model) lookFor(query func() string, skip func(q string) bool, apps []desk.App, each func(desk.Found)) *ui.Signal[sought] {
	now, stop := ui.NewSignalFunc(sought{}, nil).OwnedWrite(), func() {}
	ui.OnCleanup(func() { stop() })
	ui.Watch(query, func(q, _ string) {
		stop()
		var ctx context.Context
		ctx, stop = context.WithCancel(context.Background())
		if q = strings.TrimSpace(q); q == "" || skip(q) {
			now.Set(sought{})
			return
		}
		now.Set(sought{query: q, left: len(apps)})
		for _, app := range apps {
			go func() {
				if !typed(ctx, q) {
					return
				}
				got, err := m.svc.Folk(ctx, app, q)
				m.post(func() {
					if ctx.Err() != nil {
						return
					}
					if err != nil { // a service from before this
						got = desk.Folk{}
						var failed *desk.Failed
						if errors.As(err, &failed) && failed.Code != "unknown" {
							got = desk.Folk{In: "failed", Say: m.why(err)}
						}
					}
					was := now.Peek()
					x := sought{q, slices.Concat(was.found, got.Items), map[desk.App]string{app: got.In}, map[desk.App]desk.Folk{app: got}, was.left - 1}
					for k, v := range was.in {
						x.in[k], x.lacks[k] = v, was.lacks[k]
					}
					for _, p := range got.Items {
						each(p)
					}
					now.Set(x)
				})
			}()
		}
	})
	return now
}

// nowhere says that nobody was found, and where it looked.
func (m *Model) nowhere(x sought, apps []desk.App) string {
	t := m.T.Seek
	places := []string{t.Chatted}
	for _, app := range apps {
		switch x.in[app] {
		case "directory":
			places = append(places, t.Directory(m.appName(app)))
		case "contacts":
			places = append(places, t.Contacts(m.appName(app)))
		}
	}
	return t.NotFound(x.query, strings.Join(places, t.And))
}

// unsearched are the apps that could not be searched, each with why.
func (m *Model) unsearched(x sought, apps []desk.App) (out []string) {
	t := m.T.Seek
	for _, app := range apps {
		switch in, ok := x.in[app]; {
		case in == "failed" && x.lacks[app].Why == "scope":
			out = append(out, t.Denied(m.appName(app)))
		case in == "failed" && x.lacks[app].Why == "signin":
			out = append(out, t.SignedOut(m.appName(app)))
		case in == "failed":
			text := t.Failed(m.appName(app))
			if say := desk.Plain(x.lacks[app].Say); say != "" {
				text += "\n" + say
			}
			out = append(out, text)
		case in == "chats":
			out = append(out, t.OnlyChats(m.appName(app)))
		case ok && in == "" && app == desk.Lark:
			out = append(out, t.NoLark)
		}
	}
	return out
}

// directories are the apps to look for people in.
func (m *Model) directories() []desk.App {
	return slices.DeleteFunc(m.searched(), func(a desk.App) bool {
		return !slices.Contains([]desk.App{desk.Lark, desk.WeChat, desk.DingTalk, desk.Slack, desk.Telegram, desk.WhatsApp}, a)
	})
}

// whoField is where a person is chosen by name. Whoever is known shows at once,
// and as the user types, those that the apps find in their directories. fixed
// are other choices, in front. who has the name in the field, f its key.
func (m *Model) whoField(who *ui.Signal[string], f *folk, apps []desk.App, fixed ...string) *ui.TextInputElement {
	t := m.T.Seek
	cb := ui.ComboboxBase(who)
	now := m.lookFor(who.Get, func(q string) bool { return f.keys[q] != "" && !cb.Filtering() || slices.Contains(fixed, q) }, apps, func(p desk.Found) {
		f.add(p.Key, p.Name, p.Team, m.appName(p.App))
	})
	// Not only when there is nobody: an app that cannot be asked is said too.
	missing := func() []string { return m.unsearched(now.Get(), apps) }
	of := func() []string {
		f.grown.Get()
		q, x := strings.TrimSpace(cb.Filter()), now.Get()
		var out []string
		for _, n := range slices.Concat(fixed, f.names) {
			if len(out) < someMany && (matches(n, q) || x.has(f.keys[n])) {
				out = append(out, n)
			}
		}
		return out
	}
	cb.Input.AutoComplete(ui.AutoCompleteList).Style(s.Height(30), s.Padding(0, 10), s.Radius(8), s.BorderWidth(1), s.BorderColor(s.Palette.BorderStrong), s.Background(paper), s.FontSize(13))
	cb.Popup(func(panel ui.Element) {
		panel.Style(s.Background(paper), s.Radius(10), s.BorderWidth(1), s.BorderColor(s.Palette.BorderStrong), s.Padding(4), s.MaxWidth(310))
		ui.ScrollView().Style(s.MaxHeight(240)).Children(func() {
			ui.Column().Style(s.Width(s.Fill)).Children(func() {
				ui.For(of, func(n string) string { return n }, func(n string) {
					cb.Item(n).Style(s.Padding(6, 10), s.Gap(8), s.Radius(7), s.NoShrink(true), s.Checked(s.Background(quiet))).Children(func() {
						ui.Text(n).Style(s.FontSize(13), oneLine)
						if key := f.keys[n]; key != "" {
							ui.Text(func() string {
								f.grown.Get()
								app := desk.App("lark")
								if a, _, ok := strings.Cut(key, ":"); ok {
									app = desk.App(a)
								}
								return dotted(f.about[n], m.appName(app))
							}).Style(small, oneLine, s.Grow(1), s.MinWidth(0), s.TextAlign(s.End))
						}
					})
				})
				cb.Empty(func() {
					ui.Text(func() string {
						x := now.Get()
						switch {
						case x.query == "":
							return t.Type
						case x.left > 0:
							return t.Looking
						}
						return m.nowhere(x, apps)
					}).Style(small, s.Padding(6, 10))
				})
				ui.Show(func() bool { return now.Get().left > 0 && len(of()) > 0 }, func() {
					ui.Text(t.Looking).Style(small, s.Padding(6, 10))
				})
				ui.For(missing, func(x string) string { return x }, func(x string) { ui.Text(x).Style(small, s.Padding(4, 10)) })
			})
		})
	})
	return cb.Input
}
