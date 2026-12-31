package demo

import (
	"slices"
	"strings"

	"github.com/leeguooooo/shikigami/app/desk"
)

// bring is what the real service does with what other AIs know, with a few made-up
// ones. It says whether a was about that.
func (d *Service) bring(x *desk.Notes, a desk.Action) bool {
	i := desk.NotesImport{}
	if x.Import != nil {
		i = *x.Import
	}
	switch a.Do {
	case desk.BringLook:
		i = desk.NotesImport{Sources: []desk.NotesSource{{ID: "claude", Kind: "claude", Count: 24}, {ID: "claude-md", Kind: "claude-md", Count: 1}}}
	case desk.BringShut:
		x.Import = nil
		return true
	case desk.BringBack:
		i.Read = false
	case desk.BringFrom:
		for n := range i.Sources {
			if i.Sources[n].ID == a.Text {
				i.Sources[n].On = !i.Sources[n].On
			}
		}
	case desk.BringFolder, desk.BringWeb, desk.BringPaste:
		kind := map[desk.Verb]string{desk.BringFolder: "folder", desk.BringWeb: "web", desk.BringPaste: "paste"}[a.Do]
		i.Sources = append(i.Sources, desk.NotesSource{ID: kind, Kind: kind, Count: 1, On: true})
	case desk.BringRead:
		i.Read, i.Merged, i.Secrets = true, 2, []desk.NotesLost{{From: "~/.claude/projects/demo/memory/wifi.md", Count: 1}}
		i.Groups = []desk.NotesGroup{{ID: "shop", Kind: "claude", Name: "tea-shop", Count: 2, On: 1}}
		i.Entries, i.Open = nil, ""
	case desk.BringOpen:
		i.Entries = nil
		if i.Open = strings.TrimPrefix(a.Text, i.Open); i.Open != "" {
			i.Entries = []desk.NotesEntry{{ID: "kettle", Title: "Descale the kettle on Mondays", On: true}, {ID: "launch", Title: "The shop opens in March", Why: "project"}}
		}
	case desk.BringAll, desk.BringGroup, desk.BringOne:
		for n := range i.Entries {
			if e := &i.Entries[n]; a.Do != desk.BringOne || e.ID == a.Text {
				e.On = a.Do == desk.BringAll || !e.On
			}
		}
		if len(i.Entries) > 0 {
			on := len(slices.DeleteFunc(slices.Clone(i.Entries), func(e desk.NotesEntry) bool { return !e.On }))
			i.Groups[0].On = on
		} else {
			i.Groups[0].On = 1 - min(1, i.Groups[0].On)
		}
	case desk.BringPick:
	case desk.BringTake:
		now := d.Now()
		x.Import, x.Ended, x.Count = nil, &desk.NotesEnded{Added: i.Ticked}, x.Count+i.Ticked
		x.Batches = append([]desk.NotesBatch{{ID: now.Format("20060102-150405"), Count: i.Ticked}}, x.Batches...)
		return true
	case desk.BringUndo:
		n := slices.IndexFunc(x.Batches, func(b desk.NotesBatch) bool { return b.ID == a.Text })
		if n < 0 {
			return true
		}
		x.Ended, x.Count = &desk.NotesEnded{Removed: x.Batches[n].Count}, x.Count-x.Batches[n].Count
		x.Batches = slices.Delete(slices.Clone(x.Batches), n, n+1)
		return true
	default:
		return false
	}
	i.Ticked = 0
	for _, g := range i.Groups {
		i.Ticked += g.On
	}
	x.Import = &i
	return true
}
