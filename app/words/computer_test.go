package words

import (
	"reflect"
	"testing"
)

func TestComputer(t *testing.T) {
	for tag, c := range map[string][2]string{
		"en":      {"Off call while the Mac sleeps on macOS", "Off call while the computer sleeps on macOS"},
		"zh-Hans": {"只存在这台 Mac 上。Mac 睡着时", "只存在这台电脑上。电脑睡着时"},
		"ja":      {"この Mac にだけ保存", "このパソコンにだけ保存"},
		"es":      {"Con el Mac en reposo", "Con el ordenador en reposo"},
	} {
		if got := noMac(tag, c[0]); got != c[1] {
			t.Errorf("%s: %q", tag, got)
		}
	}
	x := struct {
		Plain string
		By    map[string][2]string
		Pair  func(string) string
	}{"this Mac", map[string][2]string{"a": {"b", "your Mac"}}, func(name string) string { return name + " wants to connect to this Mac" }}
	computer(reflect.ValueOf(&x).Elem(), "en")
	if x.Plain != "this computer" || x.By["a"][1] != "your computer" || x.Pair("Phone") != "Phone wants to connect to this computer" {
		t.Error(x.Plain, x.By, x.Pair("Phone"))
	}
	if got := x.Pair("Mac mini"); got != "Mac mini wants to connect to this Mac" {
		t.Error("changes a name:", got)
	}
}
