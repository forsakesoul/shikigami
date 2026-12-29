package words

import (
	"fmt"
	"reflect"
	"regexp"
	"strings"
)

var aMac = regexp.MustCompile(`\bMac\b`)

// Without the tab in the terminal, the switches are in Lark.
var readOnly = map[string]string{
	"en":      "This test build is not signed for release. It shows on-call and cannot change it. For that, send yourself “Shikigami” in Lark.",
	"zh-Hans": "这是没有正式签名的测试版，只能看，不能改值班。要操作，请在飞书里给自己发「式神」。",
	"ja":      "正式な署名のないテスト版です。当番の状況を見るだけで、変更はできません。操作は Lark で自分に「式神」と送ってください。",
	"es":      "Esta versión de prueba no lleva la firma definitiva. Muestra la guardia, pero no puede cambiarla. Para eso, envíate «Shikigami» en Lark.",
}

// Windows has every text speak of a computer with Windows instead of a Mac.
// Call it before anything is shown.
func Windows() {
	for tag, t := range texts {
		computer(reflect.ValueOf(t).Elem(), tag)
		t.Notify.Denied = strings.ReplaceAll(t.Notify.Denied, "macOS", "Windows")
		t.ReadOnlySub = readOnly[tag]
	}
}

func noMac(tag, text string) string {
	switch tag {
	case "zh-Hans":
		return spaced(text, "电脑")
	case "ja":
		return spaced(text, "パソコン")
	case "es":
		return aMac.ReplaceAllString(text, "ordenador")
	}
	return aMac.ReplaceAllString(text, "computer")
}

// spaced also takes away the spaces that Chinese and Japanese put around Latin
// letters.
func spaced(text, word string) string {
	for _, mac := range []string{" Mac ", " Mac", "Mac ", "Mac"} {
		text = strings.ReplaceAll(text, mac, word)
	}
	return text
}

func computer(v reflect.Value, tag string) {
	switch v.Kind() {
	case reflect.String:
		if v.CanSet() {
			v.SetString(noMac(tag, v.String()))
		}
	case reflect.Struct:
		for _, f := range v.Fields() {
			computer(f, tag)
		}
	case reflect.Array, reflect.Slice:
		for i := range v.Len() {
			computer(v.Index(i), tag)
		}
	case reflect.Map:
		for _, k := range v.MapKeys() {
			x := reflect.New(v.Type().Elem()).Elem()
			x.Set(v.MapIndex(k))
			computer(x, tag)
			v.SetMapIndex(k, x)
		}
	case reflect.Func:
		if v.IsNil() || !v.CanSet() || v.Type().NumOut() != 1 || v.Type().Out(0).Kind() != reflect.String {
			return
		}
		was := reflect.ValueOf(v.Interface())
		v.Set(reflect.MakeFunc(v.Type(), func(in []reflect.Value) []reflect.Value {
			call := was.Call
			if v.Type().IsVariadic() {
				call = was.CallSlice
			}
			out := call(in)
			for _, x := range in {
				if strings.Contains(fmt.Sprint(x), "Mac") { // a name that somebody gave
					return out
				}
			}
			said := reflect.New(v.Type().Out(0)).Elem()
			said.SetString(noMac(tag, out[0].String()))
			return []reflect.Value{said}
		}))
	}
}
