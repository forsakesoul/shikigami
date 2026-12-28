package demo

import (
	"slices"
	"time"

	"github.com/leeguooooo/shikigami/app/desk"
)

func browsers(n names) []desk.Browser {
	return []desk.Browser{
		{ID: "Default", Name: n["b1"], Connected: true, Extension: true, Used: n["y1"]},
		{ID: "Profile 1", Name: n["b2"], Connected: true, Extension: true},
		{ID: "Profile 2", Name: n["b3"], Extension: true},
		{ID: "Profile 3", Name: "Test"},
	}
}

func douyin(scene Scene, now time.Time, n names) *desk.Site {
	ago := func(m int) time.Time { return now.Add(-time.Duration(m) * time.Minute) }
	x := &desk.Site{Installed: true}
	if scene == Empty {
		return x
	}
	x.Accounts = []desk.Account{
		{ID: "y1", Name: n["y1"], Handle: "balcony_demo", Chrome: n["b1"], Browser: "Default", On: true, Read: ago(12), Next: now.Add(19 * time.Minute)},
		{ID: "y2", Name: n["y2"], Handle: "clay_demo", Chrome: n["b3"], Browser: "Profile 2", On: true, Read: ago(60 * 26), Trouble: "signed_out", Stopped: true},
	}
	x.Comments = []desk.Comment{
		{ID: "k1", Account: "y1", Title: n["w1"], From: n["v1"], Text: n["t1"], At: ago(35), State: desk.CommentOpen, Draft: n["r1"], Reason: "regular", Times: 7},
		{ID: "k2", Account: "y1", Title: n["w1"], From: n["v2"], Text: n["t2"], At: ago(52), State: desk.CommentOpen, Drafting: true},
		{ID: "k4", Account: "y2", Title: n["w2"], From: n["v4"], Text: n["t4"], At: ago(60 * 27), State: desk.CommentUnsure, Reply: n["r4"]},
		{ID: "k3", Account: "y2", Title: n["w2"], From: n["v3"], Text: n["t3"], At: ago(60 * 28), State: desk.CommentSent, Reply: n["r3"]},
	}
	x.Today = &desk.Fanfare{Own: 1, Fresh: 12, Regular: 5, Back: 1, Quiet: 2, Topics: []desk.Topic{{Text: n["q1"], N: 6}, {Text: n["q2"], N: 3}}}
	if scene == Offline {
		x.Free = now.Add(7 * time.Minute)
	}
	count(x)
	return x
}

// count keeps the numbers of the accounts true.
func count(x *desk.Site) {
	if x.Today != nil {
		now := *x.Today
		now.Waiting, now.Own = 0, 0
		for _, c := range x.Comments {
			if c.State == desk.CommentOpen {
				now.Waiting++
				if c.Reason != "" {
					now.Own++
				}
			}
		}
		x.Today = &now
	}
	for i := range x.Accounts {
		a := &x.Accounts[i]
		a.Open = 0
		for _, c := range x.Comments {
			if c.Account == a.ID && c.State != desk.CommentSent {
				a.Open++
			}
		}
	}
}

func cloneSite(x *desk.Site) *desk.Site {
	if x == nil {
		return nil
	}
	c := *x
	c.Browsers, c.Accounts, c.Comments = slices.Clone(x.Browsers), slices.Clone(x.Accounts), slices.Clone(x.Comments)
	if x.Adding != nil {
		a := *x.Adding
		c.Adding = &a
	}
	return &c
}

// site carries out what is about Douyin. Nothing is opened, looked at or sent.
func (d *Service) site(a desk.Action) error {
	x, n := d.s.Douyin, cast[d.lang]
	account := slices.IndexFunc(x.Accounts, func(y desk.Account) bool { return y.ID == a.ID })
	comment := slices.IndexFunc(x.Comments, func(y desk.Comment) bool { return y.ID == a.ID })
	browser := slices.IndexFunc(x.Browsers, func(y desk.Browser) bool { return y.ID == a.ID })
	defer count(x)
	switch a.Do {
	case desk.BrowserList:
		x.Asked, x.Browsers = true, browsers(n)
	case desk.BrowserConnect:
		if browser >= 0 {
			x.Browsers[browser].Connected, x.Browsers[browser].Extension = true, true
		}
	case desk.SignInOpen:
		if browser < 0 {
			return errGone
		}
		x.Adding = &desk.SignIn{ID: a.ID, Name: x.Browsers[browser].Name}
	case desk.SignInCancel:
		x.Adding, x.Asked, x.Browsers = nil, false, nil
	case desk.SignInCheck:
		if x.Adding == nil {
			return errGone
		}
		x.Accounts = append(x.Accounts, desk.Account{ID: "y3", Name: n["y2"] + " 2", Handle: "new_demo", Chrome: x.Adding.Name, Browser: x.Adding.ID})
		x.Adding, x.Asked, x.Browsers = nil, false, nil
	case desk.AccountLook, desk.AccountOn, desk.AccountOff, desk.AccountRemove, desk.AccountOpen:
		if account < 0 {
			return errGone
		}
		y := &x.Accounts[account]
		switch a.Do {
		case desk.AccountLook:
			y.Read, y.Trouble, x.Free = d.Now(), "", d.Now().Add(10*time.Minute)
		case desk.AccountOn:
			y.On, y.Stopped, y.Trouble = true, false, ""
		case desk.AccountOff:
			y.On = false
		case desk.AccountRemove:
			x.Accounts = slices.Delete(x.Accounts, account, account+1)
			x.Comments = slices.DeleteFunc(x.Comments, func(c desk.Comment) bool { return c.Account == a.ID })
		}
	case desk.CommentReply, desk.CommentDismiss:
		if comment < 0 {
			return errGone
		}
		if a.Do == desk.CommentDismiss {
			x.Comments = slices.Delete(x.Comments, comment, comment+1)
		} else {
			x.Comments[comment].State, x.Comments[comment].Reply = desk.CommentSent, a.Text
		}
	}
	return nil
}
