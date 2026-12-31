package main

import (
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"regexp"
	"runtime"
	"strconv"
	"strings"
	"time"

	"github.com/egoist/mygo"
)

// Who chose to wait gets the newest version that has been out for three days.
// With a release every few hours the newest of all is never that old, so it is
// looked for among all. GitHub does not list one that was taken back. shikigami
// does the same for itself (src/published.ts).
const (
	ripeAfter = 3 * 24 * time.Hour
	listPage  = 100
	listPages = 5
	listOfAll = "https://api.github.com/repos/leeguooooo/shikigami/releases"
)

// urgent stands in the notes of a version that nobody should wait for. Whoever
// reads them does not see it.
var urgent = regexp.MustCompile(`(?i)<!--\s*urgent\s*-->`)

// out is a version of the app that can be had.
type out struct {
	version, manifest string
	at                time.Time
	urgent            bool
}

func get(ctx context.Context, c *http.Client, url string) (io.ReadCloser, error) {
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, url, nil)
	if err != nil {
		return nil, err
	}
	res, err := c.Do(req)
	if err != nil {
		return nil, err
	}
	if res.StatusCode != http.StatusOK {
		_ = res.Body.Close()
		return nil, fmt.Errorf("%s: %s", url, res.Status)
	}
	return res.Body, nil
}

// published lists the versions of the app for this kind of computer, back to
// one that is older than three days.
func published(ctx context.Context, c *http.Client, list string, now time.Time) (all []out, err error) {
	for page := 1; page <= listPages; page++ {
		var got []struct {
			Tag        string    `json:"tag_name"`
			At         time.Time `json:"published_at"`
			Body       string
			Draft      bool
			Prerelease bool
			Assets     []struct {
				Name string
				URL  string `json:"browser_download_url"`
			}
		}
		ctx, cancel := context.WithTimeout(ctx, 30*time.Second)
		body, err := get(ctx, c, list+"?per_page="+strconv.Itoa(listPage)+"&page="+strconv.Itoa(page))
		if err == nil {
			err = json.NewDecoder(body).Decode(&got)
			_ = body.Close()
		}
		cancel()
		if err != nil {
			return nil, err
		}
		enough := len(got) < listPage
		for _, r := range got {
			version, ok := strings.CutPrefix(r.Tag, "app-v")
			if !ok || r.Draft || r.Prerelease || r.At.IsZero() {
				continue
			}
			for _, x := range r.Assets {
				if x.Name == "update-"+runtime.GOOS+"-universal.json" || x.Name == "update-"+runtime.GOOS+"-"+runtime.GOARCH+".json" {
					all = append(all, out{version, x.URL, r.At, urgent.MatchString(r.Body)})
					enough = enough || now.Sub(r.At) >= ripeAfter
					break
				}
			}
		}
		if enough {
			break
		}
	}
	return all, nil
}

// ripe picks from them for whoever has current: the newest there is, the one
// to install now, if any, and when the next one is old enough.
func ripe(all []out, current string, now time.Time) (newest string, to *out, next time.Time) {
	for i, x := range all {
		if mygo.CompareUpdateVersions(x.version, current) <= 0 {
			continue
		}
		if newest == "" || mygo.CompareUpdateVersions(x.version, newest) > 0 {
			newest = x.version
		}
		if due := x.at.Add(ripeAfter); now.Before(due) && !x.urgent {
			if next.IsZero() || due.Before(next) {
				next = due
			}
		} else if to == nil || mygo.CompareUpdateVersions(x.version, to.version) > 0 {
			to = &all[i]
		}
	}
	return newest, to, next
}

// one is a single version as the source of an update. The updater checks its
// signature like that of any other.
type one struct {
	c        *http.Client
	manifest string
}

func (o one) Manifest(ctx context.Context, _ bool) (io.ReadCloser, error) {
	return get(ctx, o.c, o.manifest)
}

func (o one) Open(ctx context.Context, url string) (io.ReadCloser, error) {
	return get(ctx, o.c, url)
}
