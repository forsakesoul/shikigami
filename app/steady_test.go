package main

import (
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"runtime"
	"strings"
	"testing"
	"time"
)

func TestRipe(t *testing.T) {
	now := time.Date(2027, 1, 1, 12, 0, 0, 0, time.UTC)
	ago := func(version string, hours int) out {
		return out{version: version, at: now.Add(-time.Duration(hours) * time.Hour)}
	}
	fix := ago("0.9.1", 1)
	fix.urgent = true
	often := []out{ago("0.10.0", 2), ago("0.9.0", 30), ago("0.8.0", 71), ago("0.7.0", 73), ago("0.6.0", 90)}
	for name, c := range map[string]struct {
		all        []out
		current    string
		newest, to string
		next       time.Duration
	}{
		"a release every day":        {often, "0.5.0", "0.10.0", "0.7.0", time.Hour},
		"nothing is old enough":      {often, "0.7.0", "0.10.0", "", time.Hour},
		"that one was taken back":    {append(often[:3:3], often[4]), "0.5.0", "0.10.0", "0.6.0", time.Hour},
		"something serious repaired": {append([]out{fix}, often...), "0.7.0", "0.10.0", "0.9.1", time.Hour},
		"has that repair":            {append([]out{fix}, often...), "0.9.1", "0.10.0", "", 70 * time.Hour},
		"the newest":                 {often, "0.10.0", "", "", 0},
	} {
		newest, to, next := ripe(c.all, c.current, now)
		got := ""
		if to != nil {
			got = to.version
		}
		if want := now.Add(c.next); newest != c.newest || got != c.to || c.next == 0 != next.IsZero() || c.next > 0 && !next.Equal(want) {
			t.Errorf("%s: %q, %q, %v", name, newest, got, next)
		}
	}
}

func TestPublished(t *testing.T) {
	now := time.Date(2027, 1, 1, 12, 0, 0, 0, time.UTC)
	entry := func(tag string, hours int, more, asset string) string {
		return fmt.Sprintf(`{"tag_name":%q,"published_at":%q,"assets":[{"name":%q,"browser_download_url":"https://x/%s"}]%s}`, tag, now.Add(-time.Duration(hours)*time.Hour).Format(time.RFC3339), asset, tag, more)
	}
	mine := "update-" + runtime.GOOS + "-" + runtime.GOARCH + ".json"
	first := []string{
		entry("app-v0.9.0", 1, `,"body":"- Fixed\n\n<!-- urgent -->"`, mine), entry("v0.99.0", 1, "", "shikigami.zip"), entry("app-v0.8.0", 2, `,"prerelease":true`, mine),
		entry("app-v0.7.0", 3, `,"body":"nothing urgent"`, "update-"+runtime.GOOS+"-universal.json"), entry("app-v0.6.0", 4, "", "update-plan9-mips.json"),
	}
	for len(first) < listPage {
		first = append(first, entry("v0.1.0", 5, "", "x"))
	}
	pages := 0
	s := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		pages++
		switch r.URL.Query().Get("page") {
		case "1":
			_, _ = io.WriteString(w, "["+strings.Join(first, ",")+"]")
		case "2":
			_, _ = io.WriteString(w, "["+entry("app-v0.5.0", 80, "", mine)+"]")
		default:
			w.WriteHeader(http.StatusForbidden)
		}
	}))
	defer s.Close()
	all, err := published(t.Context(), s.Client(), s.URL, now)
	if err != nil || pages != 2 || len(all) != 3 {
		t.Fatal(all, pages, err)
	}
	if x := all[0]; x.version != "0.9.0" || !x.urgent || x.manifest != "https://x/app-v0.9.0" || all[1].version != "0.7.0" || all[1].urgent || all[2].version != "0.5.0" {
		t.Error(all)
	}
	if body, err := (one{s.Client(), s.URL + "?page=2"}).Manifest(t.Context(), true); err != nil {
		t.Error(err)
	} else {
		_ = body.Close()
	}
	if _, err := (one{s.Client(), ""}).Open(t.Context(), s.URL+"?page=9"); err == nil {
		t.Error("a file that is gone was taken")
	}
}
