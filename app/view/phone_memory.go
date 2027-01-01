package view

import (
	"context"
	"fmt"
	"strings"
	"time"

	s "github.com/egoist/mygo/style"
	"github.com/egoist/mygo/ui"
	"github.com/leeguooooo/shikigami/app/desk"
	"github.com/leeguooooo/shikigami/app/icons"
)

const phoneMemoryPage = "phone-memory"

func (m *Model) phoneLibrary() {
	ui.Show(func() bool { x := m.snap.Get(); return x.Folks || x.PhoneMemory }, func() {
		ui.Row().Style(s.Gap(10), s.NoShrink(true)).Children(func() {
			ui.Show(func() bool { return m.snap.Get().Folks }, func() {
				button(m.T.Folks.Title, icons.Users, plain, func() { m.Go(pagePeople) }).Style(s.Grow(1), s.Basis(0), s.Height(44))
			})
			ui.Show(func() bool { return m.snap.Get().PhoneMemory }, func() {
				button(m.T.Memory.Title, icons.Brain, plain, func() { m.Go(phoneMemoryPage) }).Style(s.Grow(1), s.Basis(0), s.Height(44))
			})
		})
	})
}

func (m *Model) phoneMemory() {
	m.column(m.T.Memory.Title, nil)
	m.sheet(func() { m.phoneMatters("") })
}

// Results belong to this view, not to the snapshot or the phone's offline cache.
func (m *Model) phoneMatters(who string) {
	service, ok := m.svc.(desk.PhoneReader)
	if !ok {
		ui.Text(m.T.Memory.None).Style(small)
		return
	}
	t := m.T.Memory
	query := ui.NewSignal("")
	data := ui.NewSignalFunc(desk.Things{}, nil)
	busy := ui.NewSignal(false)
	failed := ui.NewSignal("")
	stop := func() {}
	ui.OnCleanup(func() { stop() })
	read := func(more bool) {
		stop()
		ctx, cancel := context.WithCancel(context.Background())
		stop = cancel
		term := strings.TrimSpace(query.Peek())
		prev := desk.Things{}
		if more {
			prev = data.Peek()
		} else {
			data.Set(prev)
		}
		busy.Set(true)
		failed.Set("")
		go func() {
			if !more && !typed(ctx, term) {
				return
			}
			page, err := service.PhoneMatters(ctx, who, term, len(prev.Matters))
			m.post(func() {
				if ctx.Err() != nil {
					return
				}
				busy.Set(false)
				if err != nil {
					failed.Set(m.words(err))
					return
				}
				page.Matters = append(prev.Matters, page.Matters...)
				data.Set(page)
			})
		}()
	}
	ui.SearchField(query).Placeholder(t.PhoneSearch).Label(t.PhoneSearch).Style(s.Height(36))
	ui.Watch(query.Get, func(string, string) { read(false) })
	read(false)
	ui.DynamicOn(func() string { return fmt.Sprintf("%+v", data.Get().Matters) }, func(string) {
		groups := phoneGroups(data.Peek().Matters)
		for i, rows := range groups {
			if len(rows) == 0 {
				continue
			}
			label := []string{t.PhoneWaiting, t.Going, t.Done}[i]
			ui.Row().Style(s.Align(s.Center), s.Gap(8), s.NoShrink(true)).Children(func() {
				pill(label, []tone{toneWait, toneAccent, toneGood}[i])
				ui.Text(fmt.Sprint(len(rows))).Style(small)
			})
			ui.Column().Style(card, s.NoShrink(true)).Children(func() {
				for j, v := range rows {
					if j > 0 {
						line()
					}
					ui.Column().Style(s.Padding(12, 14), s.Gap(5), s.NoShrink(true)).Children(func() {
						ui.Row().Style(s.Align(s.Start), s.Gap(8)).Children(func() {
							ui.Text(v.Title).Style(strong, s.Grow(1), s.MinWidth(0)).Selectable()
							ui.Text(v.To.Local().Format(time.DateOnly)).Style(small, s.NoShrink(true))
						})
						if v.Outcome != "" {
							ui.Text(v.Outcome).Style(normal).Selectable()
						}
					})
				}
			})
		}
	})
	ui.Show(busy.Get, func() { ui.Spinner().Style(s.Width(18), s.Height(18)) })
	ui.Show(func() bool { return failed.Get() != "" }, func() {
		ui.Text(failed.Get).Style(small)
		button(m.T.Net.TryAgain, icons.RefreshCw, plain, func() { read(len(data.Peek().Matters) > 0) })
	})
	ui.Show(func() bool { return !busy.Get() && failed.Get() == "" && len(data.Get().Matters) == 0 }, func() {
		ui.Text(func() string {
			if query.Get() != "" {
				return t.NotFound
			}
			if who != "" {
				return t.NoneWith
			}
			return t.None
		}).Style(small)
	})
	ui.Show(func() bool { x := data.Get(); return !busy.Get() && failed.Get() == "" && len(x.Matters) < x.Total }, func() {
		button(func() string { x := data.Get(); return t.More(x.Total - len(x.Matters)) }, nil, plain, func() { read(true) })
	})
}

// Preserve the Mac's ranking within each group, including after paging.
func phoneGroups(rows []desk.Thing) (groups [3][]desk.Thing) {
	for _, v := range rows {
		i := 1
		switch v.State {
		case "waits":
			i = 0
		case "done":
			i = 2
		}
		groups[i] = append(groups[i], v)
	}
	return groups
}
