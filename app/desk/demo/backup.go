package demo

import (
	"time"

	"github.com/leeguooooo/shikigami/app/desk"
)

// backup is a few copies, made up.
func backup(now time.Time) *desk.Backup {
	at := func(id string, hours int, why, version string) desk.Copy {
		return desk.Copy{ID: id, At: now.Add(-time.Duration(hours) * time.Hour), Why: why, Version: version}
	}
	return &desk.Backup{List: []desk.Copy{at("b1", 3, "day", "0.88.0"), at("b2", 20, "update", "0.87.1"), at("b3", 27, "day", "0.87.1"), at("b4", 51, "day", "0.87.1")}}
}

// The demo has no files: this password is the right one for all of them.
const Password = "demo password"

func fits(password string) error {
	if password != Password {
		return desk.ErrPassword
	}
	return nil
}

// goBack pauses everything, and keeps what there was.
func (d *Service) goBack(id string) error {
	for _, c := range d.s.Backup.List {
		if c.ID != id {
			continue
		}
		next := *d.s.Backup
		next.Last = &desk.WentBack{At: d.Now(), To: c.At}
		next.List = append([]desk.Copy{{ID: "b0", At: d.Now(), Why: "back", Version: "0.88.0"}}, next.List...)
		d.s.Backup = &next
		return nil
	}
	return errGone
}
