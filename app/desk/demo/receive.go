package demo

import "github.com/leeguooooo/shikigami/app/desk"

func receive(apps []desk.Connection) *desk.Receive {
	x := &desk.Receive{X: &desk.Posts{On: true, Browser: "Work"}, Hooks: []desk.Hook{{Host: "claude", On: true}, {Host: "codex"}}}
	for _, c := range apps {
		if c.Connected {
			r := desk.Receiver{App: c.App, Auto: "off"}
			if len(x.Apps) == 0 {
				r.Auto, r.Every = "on", 20
			}
			x.Apps = append(x.Apps, r)
		}
	}
	return x
}

func received(x *desk.Receive, a desk.Action) error {
	on := a.Text == "on"
	switch {
	case x == nil:
	case a.Do == desk.ReceiveAuto:
		for i := range x.Apps {
			if r := &x.Apps[i]; string(r.App) == a.ID {
				r.Auto, r.Every = "off", 0
				if on {
					r.Auto, r.Every = "on", 20
				}
				return nil
			}
		}
	case a.Do == desk.ReceiveHook:
		for i := range x.Hooks {
			if x.Hooks[i].Host == a.ID {
				x.Hooks[i].On = on
				return nil
			}
		}
	case x.X != nil && a.ID == "comments":
		x.X.Comments = on
		return nil
	case x.X != nil && a.ID == "x":
		x.X.On = on
		return nil
	}
	return errGone
}
