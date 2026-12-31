package link

import (
	"slices"
	"testing"
	"time"
)

func TestReadStats(t *testing.T) {
	x, err := readStats([]byte(`{"state":"waits","at":1767693600000,"next":"{\n  \"v\": 1\n}","counted":true}`))
	if err != nil || x.State != "waits" || !x.At.Equal(time.UnixMilli(1767693600000)) || x.Next != "{\n  \"v\": 1\n}" || !x.Counted {
		t.Errorf("%+v, %v", x, err)
	}
	x, err = readStats([]byte(`{"state":"ask","again":true,"next":"a","like":"b","counted":true}`))
	if err != nil || !x.Again || x.Next != "a" || x.Like != "b" {
		t.Errorf("%+v, %v", x, err)
	}
	x, err = readStats([]byte(`{"state":"banned","by":"admin","path":"/etc/shikigami/no-stats","why":"","counted":true}`))
	if err != nil || x.State != "banned" || x.By != "admin" || x.Path != "/etc/shikigami/no-stats" || !x.At.IsZero() {
		t.Errorf("%+v, %v", x, err)
	}
	if _, err := readStats([]byte("Usage")); err == nil {
		t.Error("read what is not JSON")
	}
}

func TestAsUser(t *testing.T) {
	got := asUser([]string{"PATH=/bin", "CLAUDECODE=1", "CODEX_THREAD_ID=x", "CODEX_HOME=/x", "TERM_SESSION_ID=y"})
	if !slices.Equal(got, []string{"PATH=/bin", "CODEX_HOME=/x", "TERM_SESSION_ID=y"}) {
		t.Error(got)
	}
}
