package icons

import "github.com/egoist/mygo/ui"

var named = map[string]*ui.SVG{}

// Named is the icon that a tool of the use family asks for by Lucide's name.
// One that this app does not have yet is the page's own.
func Named(name string) *ui.SVG {
	if x := named[name]; x != nil {
		return x
	}
	x := Blocks
	if _, err := files.ReadFile("lucide/" + name + ".svg"); err == nil {
		x = lucide(name)
	}
	named[name] = x
	return x
}
