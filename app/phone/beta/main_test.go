package main

import (
	"bytes"
	"context"
	"crypto/ecdsa"
	"crypto/elliptic"
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"encoding/json"
	"io"
	"math/big"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/leeguooooo/shikigami/app/words"
)

var noon = time.Date(2027, 1, 2, 12, 0, 0, 0, time.UTC)

func TestNext(t *testing.T) {
	fresh := build{id: "3", version: "0.43.0", usable: true}
	sent := func(version, review string, ago time.Duration) build {
		return build{id: "2", version: version, usable: true, public: true, review: review, submitted: noon.Add(-ago)}
	}
	for name, x := range map[string]struct {
		builds []build
		now    bool
		want   string
	}{
		"the first":                     {[]build{fresh}, false, "3"},
		"one that Apple still reads":    {[]build{{id: "4", version: "0.44.0"}, fresh}, false, "3"},
		"within a day":                  {[]build{fresh, sent("0.42.0", "APPROVED", 23*time.Hour)}, false, ""},
		"within a day, urgent":          {[]build{fresh, sent("0.42.0", "APPROVED", time.Hour)}, true, "3"},
		"after a day":                   {[]build{fresh, sent("0.42.0", "APPROVED", 25*time.Hour)}, false, "3"},
		"one in review":                 {[]build{fresh, sent("0.42.0", "IN_REVIEW", 50*time.Hour)}, false, ""},
		"one in review, urgent":         {[]build{fresh, sent("0.42.0", "IN_REVIEW", 50*time.Hour)}, true, "3"},
		"same version in review":        {[]build{fresh, sent("0.43.0", "WAITING_FOR_REVIEW", 50*time.Hour)}, true, ""},
		"rejected":                      {[]build{fresh, sent("0.42.0", "REJECTED", 50*time.Hour)}, false, ""},
		"rejected, and repaired":        {[]build{fresh, sent("0.42.0", "REJECTED", time.Hour)}, true, "3"},
		"the newest is out":             {[]build{sent("0.42.0", "APPROVED", 50*time.Hour)}, true, ""},
		"approved but not in the group": {[]build{{id: "5", version: "0.43.0", usable: true, review: "APPROVED"}}, false, "5"},
		"none":                          {nil, true, ""},
	} {
		b, why := next(x.builds, noon, x.now)
		got := ""
		if b != nil {
			got = b.id
		}
		if got != x.want || (b == nil) != (why != "") {
			t.Errorf("%s: %q %q, want %q", name, got, why, x.want)
		}
	}
}

func TestTexts(t *testing.T) {
	if len([]rune(notes)) > 4000 {
		t.Error("Apple takes 4000 characters of notes")
	}
	en := words.For("en")
	for _, s := range []string{en.TryDemo, en.LeaveDemo, en.Demo} {
		if !strings.Contains(notes, "\""+s+"\"") {
			t.Errorf("the notes do not name %q as the app does", s)
		}
	}
	for _, x := range texts {
		speaks := words.For("en")
		if x.words != "" {
			speaks = words.For(x.words)
		}
		for _, s := range []string{x.about, x.always} {
			if !strings.Contains(s, speaks.TryDemo) {
				t.Errorf("%s does not name the button %q", x.locale, speaks.TryDemo)
			}
		}
		one, more := x.whatsNew("0.39.0", ""), x.whatsNew("0.39.0", "0.36.0")
		if !strings.Contains(one, "0.39.0") || !strings.Contains(one, "· ") || strings.Count(more, "· ") <= strings.Count(one, "· ") {
			t.Errorf("%s: %q, then %q", x.locale, one, more)
		}
		if none := x.whatsNew("0.33.2", ""); strings.Contains(none, "· ") || !strings.Contains(none, "0.33.2") {
			t.Errorf("%s, nothing for a phone: %q", x.locale, none)
		}
		for _, s := range []string{x.about, one, more, x.small, x.always} {
			if strings.Contains(s, "WeChat") || strings.Contains(s, "微信") || len([]rune(s)) > 4000 {
				t.Errorf("%s: %q", x.locale, s)
			}
		}
	}
}

// apple is App Store Connect made up.
type apple struct {
	t      *testing.T
	data   map[string]any // answers to GET by path
	writes []string
	sent   []string
}

func (a *apple) ServeHTTP(w http.ResponseWriter, q *http.Request) {
	if q.Header.Get("Authorization") != "Bearer x" {
		a.t.Error("no token")
	}
	if q.Method != http.MethodGet {
		b, _ := io.ReadAll(q.Body)
		a.writes, a.sent = append(a.writes, q.Method+" "+q.URL.Path), append(a.sent, string(b))
		_ = json.NewEncoder(w).Encode(m{"data": m{"type": "x", "id": "new", "attributes": m{"publicLink": "https://testflight.apple.com/join/Abc123"}}})
		return
	}
	x, ok := a.data[q.URL.Path]
	if !ok {
		x = m{"data": []m{}}
	}
	_ = json.NewEncoder(w).Encode(x)
}

func (a *apple) run(r run, env map[string]string) (string, error) {
	a.t.Helper()
	a.writes, a.sent = nil, nil
	s := httptest.NewServer(a)
	defer s.Close()
	var out bytes.Buffer
	r.base, r.out, r.at = s.URL, &out, noon
	r.env = func(k string) string { return env[k] }
	r.token = func() (string, error) { return "x", nil }
	err := r.all(context.Background())
	return out.String(), err
}

func made(t *testing.T) *apple {
	return &apple{t: t, data: map[string]any{
		"/v1/apps":                         m{"data": []m{{"type": "apps", "id": "wrong", "attributes": m{"bundleId": bundle + ".x"}}, {"type": "apps", "id": "app", "attributes": m{"bundleId": bundle}}}},
		"/v1/apps/app/betaAppReviewDetail": m{"data": m{"type": "betaAppReviewDetails", "id": "app", "attributes": m{}}},
		"/v1/builds": m{"data": []m{{"type": "builds", "id": "b", "attributes": m{"version": "1", "processingState": "VALID"},
			"relationships": m{"preReleaseVersion": m{"data": m{"id": "v"}}, "buildBetaDetail": m{"data": m{"id": "b"}}, "betaAppReviewSubmission": m{"data": nil}, "betaGroups": m{"data": []m{}}}}},
			"included": []m{{"type": "preReleaseVersions", "id": "v", "attributes": m{"version": "0.42.0"}}, {"type": "buildBetaDetails", "id": "b", "attributes": m{"externalBuildState": "READY_FOR_BETA_SUBMISSION", "autoNotifyEnabled": false}}}},
	}}
}

var contact = map[string]string{"BETA_FEEDBACK_EMAIL": "a@example.com", "BETA_CONTACT_FIRST_NAME": "Mira", "BETA_CONTACT_LAST_NAME": "Sol", "BETA_CONTACT_PHONE": "+10000000", "BETA_CONTACT_EMAIL": "b@example.com"}

func TestFirstTime(t *testing.T) {
	a := made(t)
	out, err := a.run(run{}, nil)
	if err != nil || len(a.writes) > 0 || !strings.Contains(out, "missing: BETA_FEEDBACK_EMAIL") || !strings.Contains(out, "would send 0.42.0") {
		t.Fatalf("only looking: %v, wrote %v\n%s", err, a.writes, out)
	}
	if _, err := a.run(run{do: true}, nil); err == nil || len(a.writes) > 0 {
		t.Fatalf("without an address: %v, wrote %v", err, a.writes)
	}
	if out, err := a.run(run{do: true, auto: true}, contact); err != nil || out != "" || len(a.writes) > 0 {
		t.Fatalf("by itself before there is a group: %v %q %v", err, out, a.writes)
	}
	out, err = a.run(run{do: true}, contact)
	if err != nil {
		t.Fatal(err)
	}
	if n := len(a.writes); a.writes[0] != "POST /v1/betaGroups" || a.writes[n-2] != "POST /v1/betaGroups/new/relationships/builds" || a.writes[n-1] != "POST /v1/betaAppReviewSubmissions" {
		t.Errorf("wrote %q", a.writes)
	}
	if strings.Contains(strings.Join(a.sent, ""), "\"publicLinkEnabled\":true") {
		t.Error("the link was opened before the review")
	}
	for _, private := range contact {
		if strings.Contains(out, private) {
			t.Errorf("printed %q", private)
		}
	}
}

func TestApproved(t *testing.T) {
	a := made(t)
	groupOf := func(more m) {
		at := m{"name": group, "isInternalGroup": false}
		for k, v := range more {
			at[k] = v
		}
		a.data["/v1/betaGroups"] = m{"data": []m{{"type": "betaGroups", "id": "g", "attributes": at}}}
	}
	groupOf(nil)
	x := a.data["/v1/builds"].(m)
	rel := x["data"].([]m)[0]["relationships"].(m)
	rel["betaGroups"] = m{"data": []m{{"id": "g"}}}
	rel["betaAppReviewSubmission"] = m{"data": m{"id": "s"}}
	x["included"] = append(x["included"].([]m), m{"type": "betaAppReviewSubmissions", "id": "s", "attributes": m{"betaReviewState": "APPROVED", "submittedDate": "2027-01-01T03:00:00-08:00"}})

	if out, err := a.run(run{do: true, auto: true}, contact); err != nil || out != "" || len(a.writes) > 0 {
		t.Errorf("by itself with nothing to send: %v %q %v", err, out, a.writes)
	}
	out, err := a.run(run{do: true}, contact)
	last := a.sent[len(a.sent)-1]
	if err != nil || !strings.Contains(last, "\"publicLinkEnabled\":true") || !strings.Contains(last, "\"publicLinkLimit\":1000") || !strings.Contains(out, "/join/Abc123") {
		t.Errorf("not opened: %v %s\n%s", err, last, out)
	}
	groupOf(m{"publicLink": "https://testflight.apple.com/join/Abc123", "publicLinkEnabled": false})
	if _, err := a.run(run{do: true}, contact); err != nil || strings.Contains(strings.Join(a.sent, ""), "publicLinkEnabled") {
		t.Errorf("a closed link was opened: %v", err)
	}
	if _, err := a.run(run{do: true, open: true}, contact); err != nil || !strings.Contains(strings.Join(a.sent, ""), "publicLinkEnabled") {
		t.Errorf("not opened again: %v", err)
	}
}

func TestSign(t *testing.T) {
	key, err := ecdsa.GenerateKey(elliptic.P256(), rand.Reader)
	if err != nil {
		t.Fatal(err)
	}
	token, err := sign(key, "id", "issuer", noon)
	if err != nil {
		t.Fatal(err)
	}
	parts := strings.Split(token, ".")
	sig, _ := base64.RawURLEncoding.DecodeString(parts[2])
	sum := sha256.Sum256([]byte(parts[0] + "." + parts[1]))
	if len(sig) != 64 || !ecdsa.Verify(&key.PublicKey, sum[:], new(big.Int).SetBytes(sig[:32]), new(big.Int).SetBytes(sig[32:])) {
		t.Error("the signature is wrong")
	}
}
