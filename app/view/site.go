package view

import (
	"context"
	"errors"
	"slices"
	"time"

	s "github.com/egoist/mygo/style"
	"github.com/egoist/mygo/ui"

	"github.com/leeguooooo/shikigami/app/desk"
)

// entering is the question before a session signs in to a website.
type entering struct {
	ask    desk.Ask
	choice *ui.Signal[int]
	wrong  *ui.Signal[string]
	busy   *ui.Signal[bool]
}

var siteChoices = [4]string{desk.SiteOnce, desk.SiteToday, desk.SiteAlways, desk.SiteProject}

// signIn shows the question. Where it cannot be agreed to, as on a phone or
// while another Mac is looked at, it says where.
func (m *Model) signIn(a desk.Ask) {
	if !a.Site.Here || m.afar() {
		m.say(ui.Toast{Title: m.T.SignIn.OnMac})
		return
	}
	m.entering.Set(&entering{a, ui.NewSignal(0), ui.NewSignal(""), ui.NewSignal(false)})
}

// signInButton is the one that agrees, or a line that says where to.
func (m *Model) signInButton(a desk.Ask) {
	if !a.Site.Here || m.afar() {
		ui.Text(m.T.SignIn.OnMac).Style(small, s.NoWrap(true))
		return
	}
	button(m.T.AgreeDots, nil, primary, func() { m.signIn(a) }).Disabled(m.locked)
}

func (m *Model) signInDialog() {
	ui.DialogFor(m.entering, func(x *entering, panel ui.Element) {
		t, at := m.T.SignIn, x.ask.Site
		title := t.Title(at.Host)
		panel.Label(title).Style(s.Width(500), s.Padding(24), s.Radius(14))
		fact := func(name string, lines ...string) {
			ui.Column().Style(s.Gap(3)).Children(func() {
				ui.Text(name).Style(small)
				ui.Text(lines[0]).Style(strong).Selectable()
				for _, l := range lines[1:] {
					ui.Text(l).Style(small, s.TextColor(amber))
				}
			})
		}
		ui.Column().Style(s.Gap(12)).Children(func() {
			ui.Text(title).Style(heading)
			site := []string{at.Host}
			if at.Frame != "" {
				site = append(site, t.Frame(at.Frame))
			}
			fact(t.Website, site...)
			fact(t.Account, at.Name)
			if at.Project != "" {
				fact(m.T.Same.Project, at.Project)
			}
			ui.Column().Style(s.Gap(4)).Children(func() {
				ui.Text(t.Asks).Style(small)
				ui.ScrollView().Style(s.MaxHeight(140), s.Padding(10, 12), s.Radius(10), s.Background(quiet)).Children(func() {
					ui.Text(at.Why).Style(normal).Selectable()
				})
			})
			switch {
			case at.Guarded:
				ui.Text(t.Guarded).Style(normal)
			case at.Project == "":
				ui.Text(t.NoFolder).Style(normal)
			default:
				ui.Segmented(x.choice, t.Choices[:]...).Label(title)
			}
			ui.Text(func() string { return t.Subs[x.choice.Get()] }).Style(small)
			ui.Show(func() bool { return x.wrong.Get() != "" }, func() { ui.Text(x.wrong.Get).Style(small, s.TextColor(red)) })
			ui.Row().Style(s.Gap(8), s.Justify(s.End), s.Margin(4, 0, 0, 0)).Children(func() {
				button(m.T.Cancel, nil, plain, func() { m.entering.Set(nil) }).Focus()
				button(t.Yes, nil, primary, func() { m.letIn(x) }).Disabled(func() bool { return x.busy.Get() })
			})
		})
	})
}

func (m *Model) letIn(x *entering) {
	choice, until := siteChoices[x.choice.Peek()], shareUntil(time.Now(), 0)
	x.busy.Set(true)
	x.wrong.Set("")
	go func() {
		err := m.svc.Enter(context.Background(), x.ask, choice, until)
		m.post(func() {
			x.busy.Set(false)
			if errors.Is(err, desk.ErrNotOwner) {
				x.wrong.Set(m.T.SignIn.NotYou)
				return
			}
			m.entering.Set(nil)
			if err != nil {
				m.fail(err)
				return
			}
			m.say(ui.Toast{Title: m.T.SignIn.Done})
		})
	}()
}

// signsIn finds a request to sign in.
func (m *Model) signsIn(id string) (desk.Ask, bool) {
	all := m.snap.Peek().Asks
	i := slices.IndexFunc(all, func(a desk.Ask) bool { return a.ID == id && a.Site.Host != "" })
	if i < 0 {
		return desk.Ask{}, false
	}
	return all[i], true
}
