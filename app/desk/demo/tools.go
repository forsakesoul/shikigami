package demo

import (
	_ "embed"
	"encoding/json"
	"slices"
	"strconv"
	"strings"

	"github.com/leeguooooo/shikigami/app/desk"
	"github.com/leeguooooo/shikigami/app/words"
)

// What the use manager publishes of some of its tools, in four languages.
//
//go:embed tools.json
var published []byte

// in keeps one language of everything below v.
func in(v any, lang string) any {
	switch x := v.(type) {
	case []any:
		for i := range x {
			x[i] = in(x[i], lang)
		}
	case map[string]any:
		if _, ok := x["en"]; ok {
			return x[lang]
		}
		for k := range x {
			x[k] = in(x[k], lang)
		}
	}
	return v
}

func tools(scene Scene, lang string) *desk.Toolbox {
	if scene == Offline {
		return &desk.Toolbox{Asked: true, Trouble: &desk.ToolTrouble{What: "list"}}
	}
	var all any
	if err := json.Unmarshal(published, &all); err != nil {
		panic(err)
	}
	b, _ := json.Marshal(in(all, strings.TrimSuffix(lang, "-Hans")))
	var got struct {
		Groups []desk.ToolGroup
		Tools  []struct {
			Name string
			desk.Tool
		}
	}
	if err := json.Unmarshal(b, &got); err != nil {
		panic(err)
	}
	x := &desk.Toolbox{Asked: true, Groups: got.Groups}
	for _, t := range got.Tools {
		y := t.Tool
		y.ID, y.Latest, y.Source, y.State = t.Name, "1.4.0", "https://github.com/leeguooooo/"+t.Name, desk.ToolNone
		if scene != Empty && scene != Fresh {
			switch y.ID {
			case "iphone-use":
				y.State, y.Step, y.Version = desk.ToolStep, "connect-phone", y.Latest
			case "wechat-use":
				y.State, y.Step, y.Version, y.Uses = desk.ToolStep, "activate", y.Latest, []string{"wechat"}
			case "mail-use":
				y.State, y.Version, y.Behind, y.Uses = desk.ToolReady, "1.3.2", true, []string{"mail"}
			case "memory-use", "ocs":
				y.State, y.Version = desk.ToolReady, y.Latest
			}
		}
		x.Items = append(x.Items, y)
	}
	return x
}

func cloneTools(x *desk.Toolbox) *desk.Toolbox {
	if x == nil {
		return nil
	}
	c := *x
	c.Items = slices.Clone(x.Items)
	if x.Tried != nil {
		t := *x.Tried
		c.Tried = &t
	}
	return &c
}

// toolDetail is what the real service lists before it installs or removes.
func (d *Service) toolDetail(a desk.Action) string {
	i := slices.IndexFunc(d.s.Tools.Items, func(t desk.Tool) bool { return t.ID == a.ID })
	if i < 0 || a.Do == desk.ToolTry {
		return ""
	}
	x, w := d.s.Tools.Items[i], words.For(d.lang).Tools
	if a.Do == desk.ToolGuard {
		return ""
	}
	if a.Do == desk.ToolRemove {
		return "~/.local/bin/" + x.ID
	}
	list := []string{x.Source}
	for _, k := range x.Installs {
		list = append(list, "· "+w.Installs[k])
	}
	return strings.Join(list, "\n")
}

// tool carries out what is about the tools. Nothing is installed or removed.
func (d *Service) tool(a desk.Action) error {
	d.fill()
	x := d.s.Tools
	switch a.Do {
	case desk.ToolsList:
		if x.Trouble != nil {
			d.s.Tools = tools(Empty, d.lang)
		}
		return nil
	case desk.ToolCalm:
		x.Trouble = nil
		return nil
	case desk.ToolEnd:
		x.Tried = nil
		return nil
	}
	i := slices.IndexFunc(x.Items, func(t desk.Tool) bool { return t.ID == a.ID })
	if i < 0 {
		return errGone
	}
	t := &x.Items[i]
	switch a.Do {
	case desk.ToolCopy:
		x.Copies = slices.DeleteFunc(slices.Clone(x.Copies), func(c desk.ToolCopies) bool { return c.ID == a.ID })
	case desk.ToolAdd, desk.ToolUpgrade, desk.ToolFix:
		t.State, t.Step, t.Version, t.Behind = desk.ToolReady, "", t.Latest, false
	case desk.ToolGuard:
		t.Open = false
	case desk.ToolRemove:
		t.State, t.Step, t.Version, t.Uses, t.Behind = desk.ToolNone, "", "", nil, false
	case desk.ToolTry:
		n, err := strconv.Atoi(a.Text)
		if err != nil || t.Page == nil || n < 0 || n >= len(t.Page.Tries) {
			return errGone
		}
		x.Tried = &desk.Tried{ID: t.ID, Say: t.Page.Tries[n].Say, State: "done", Text: words.For(d.lang).Tools.Art[4] + "  6° – 11°\n" + words.For(d.lang).Tools.Art[5], Session: "s1"}
	}
	return nil
}
