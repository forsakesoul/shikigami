// Runs the open test of the iPhone app in TestFlight. public-beta.sh says how to call it.
package main

import (
	"bytes"
	"context"
	"crypto/ecdsa"
	"crypto/rand"
	"crypto/sha256"
	"crypto/x509"
	"encoding/base64"
	"encoding/json"
	"encoding/pem"
	"errors"
	"flag"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"strings"
	"time"

	"github.com/leeguooooo/shikigami/app/desk"
)

const (
	bundle = "com.leeguooooo.shikigami.phone"
	group  = "Public"
	limit  = 1000 // testers; Apple allows 10,000
	pause  = 24 * time.Hour
)

func main() {
	var r run
	flag.BoolVar(&r.do, "do", false, "do it, not only say it")
	flag.BoolVar(&r.now, "now", false, "do not wait for a day to pass")
	flag.BoolVar(&r.open, "open", false, "open a link again that was closed by hand")
	flag.BoolVar(&r.copyContact, "contact-from-app-store", false, "take the contact from the App Store version")
	flag.BoolVar(&r.auto, "auto", false, "for autorelease.sh: --do, only once the group is there, and quiet while there is nothing to do")
	flag.Parse()
	r.do = r.do || r.auto
	r.env, r.at, r.out, r.base = os.Getenv, time.Now(), os.Stdout, "https://api.appstoreconnect.apple.com"
	key, err := readKey()
	if err == nil {
		r.token = func() (string, error) {
			return sign(key, os.Getenv("ASC_KEY_ID"), os.Getenv("ASC_ISSUER_ID"), time.Now())
		}
		ctx, cancel := context.WithTimeout(context.Background(), 5*time.Minute)
		defer cancel()
		err = r.all(ctx)
	}
	if err != nil {
		fmt.Fprintln(os.Stderr, "public beta:", err)
		os.Exit(1)
	}
}

func readKey() (*ecdsa.PrivateKey, error) {
	id := os.Getenv("ASC_KEY_ID")
	if id == "" || os.Getenv("ASC_ISSUER_ID") == "" {
		return nil, errors.New("needs ASC_KEY_ID and ASC_ISSUER_ID")
	}
	path := os.Getenv("ASC_KEY_PATH")
	if path == "" {
		home, err := os.UserHomeDir()
		if err != nil {
			return nil, err
		}
		path = filepath.Join(home, ".appstoreconnect/private_keys/AuthKey_"+id+".p8")
	}
	data, err := os.ReadFile(path)
	if err != nil {
		return nil, err
	}
	block, _ := pem.Decode(data)
	if block == nil {
		return nil, errors.New("the key is not a .p8 file")
	}
	k, err := x509.ParsePKCS8PrivateKey(block.Bytes)
	if err != nil {
		return nil, errors.New("the key cannot be read")
	}
	key, ok := k.(*ecdsa.PrivateKey)
	if !ok {
		return nil, errors.New("the key is of another kind")
	}
	return key, nil
}

// sign makes the token that App Store Connect asks for, good for ten minutes.
func sign(key *ecdsa.PrivateKey, id, issuer string, now time.Time) (string, error) {
	part := func(v any) string {
		b, _ := json.Marshal(v)
		return base64.RawURLEncoding.EncodeToString(b)
	}
	body := part(map[string]string{"alg": "ES256", "kid": id, "typ": "JWT"}) + "." +
		part(map[string]any{"iss": issuer, "iat": now.Unix(), "exp": now.Add(10 * time.Minute).Unix(), "aud": "appstoreconnect-v1"})
	sum := sha256.Sum256([]byte(body))
	r, s, err := ecdsa.Sign(rand.Reader, key, sum[:])
	if err != nil {
		return "", err
	}
	sig := make([]byte, 64)
	r.FillBytes(sig[:32])
	s.FillBytes(sig[32:])
	return body + "." + base64.RawURLEncoding.EncodeToString(sig), nil
}

type run struct {
	do, now, open, auto, copyContact bool

	env   func(string) string
	at    time.Time
	out   io.Writer
	base  string
	token func() (string, error)
}

func (r *run) say(format string, a ...any) {
	line := fmt.Sprintf(format, a...)
	if r.auto {
		line = r.at.Format("2006-01-02 15:04:05") + " public beta: " + line
	}
	fmt.Fprintln(r.out, line)
}

type thing struct {
	Type          string         `json:"type"`
	ID            string         `json:"id"`
	Attributes    map[string]any `json:"attributes"`
	Relationships map[string]struct {
		Data json.RawMessage `json:"data"`
	} `json:"relationships"`
}

func (t thing) str(name string) string { s, _ := t.Attributes[name].(string); return s }
func (t thing) yes(name string) bool   { b, _ := t.Attributes[name].(bool); return b }

func (t thing) time(name string) time.Time {
	at, _ := time.Parse(time.RFC3339, t.str(name))
	return at
}

// ids are those that a relationship leads to, one or many.
func (t thing) ids(name string) (out []string) {
	data := t.Relationships[name].Data
	var one thing
	var many []thing
	if json.Unmarshal(data, &many) != nil && json.Unmarshal(data, &one) == nil {
		many = []thing{one}
	}
	for _, x := range many {
		if x.ID != "" {
			out = append(out, x.ID)
		}
	}
	return out
}

type answer struct {
	Data     json.RawMessage `json:"data"`
	Included []thing         `json:"included"`
}

func (a answer) list() (out []thing) { _ = json.Unmarshal(a.Data, &out); return out }
func (a answer) one() (out thing)    { _ = json.Unmarshal(a.Data, &out); return out }

func (r *run) call(ctx context.Context, method, path string, body any) (out answer, err error) {
	var send io.Reader
	if body != nil {
		b, err := json.Marshal(body)
		if err != nil {
			return out, err
		}
		send = bytes.NewReader(b)
	}
	ctx, cancel := context.WithTimeout(ctx, time.Minute)
	defer cancel()
	req, err := http.NewRequestWithContext(ctx, method, r.base+path, send)
	if err != nil {
		return out, err
	}
	token, err := r.token()
	if err != nil {
		return out, err
	}
	req.Header.Set("Authorization", "Bearer "+token)
	if body != nil {
		req.Header.Set("Content-Type", "application/json")
	}
	res, err := http.DefaultClient.Do(req)
	if err != nil {
		return out, err
	}
	defer res.Body.Close()
	data, err := io.ReadAll(io.LimitReader(res.Body, 16<<20))
	if err != nil {
		return out, err
	}
	if res.StatusCode >= 300 {
		// Only Apple's title and code: a detail may repeat what was sent, such as a phone number.
		var x struct {
			Errors []struct{ Code, Title string }
		}
		_ = json.Unmarshal(data, &x)
		why := ""
		for _, e := range x.Errors {
			why += "; " + e.Code + " " + e.Title
		}
		return out, fmt.Errorf("%s %s: %d%s", method, strings.SplitN(path, "?", 2)[0], res.StatusCode, why)
	}
	if len(data) > 0 {
		err = json.Unmarshal(data, &out)
	}
	return out, err
}

func (r *run) get(ctx context.Context, path string, query ...string) (answer, error) {
	q := url.Values{}
	for i := 0; i < len(query); i += 2 {
		q.Set(query[i], query[i+1])
	}
	if len(q) > 0 {
		path += "?" + q.Encode()
	}
	return r.call(ctx, http.MethodGet, path, nil)
}

type m = map[string]any

func to(kind, id string) m { return m{"data": m{"type": kind, "id": id}} }

// change says what it changes, and does it only with --do.
func (r *run) change(ctx context.Context, what, method, path string, body any) (answer, error) {
	if !r.do {
		r.say("would %s", what)
		return answer{}, nil
	}
	a, err := r.call(ctx, method, path, body)
	if err == nil {
		r.say("done: %s", what)
	}
	return a, err
}

// build is one that was uploaded, with where Apple's review of it stands.
type build struct {
	id, detail, number, version string
	usable, public, noNotice    bool
	external, review            string
	submitted, expires          time.Time
}

func (r *run) builds(ctx context.Context, app, group string) (out []build, err error) {
	a, err := r.get(ctx, "/v1/builds", "filter[app]", app, "filter[preReleaseVersion.platform]", "IOS", "sort", "-uploadedDate", "limit", "50",
		"include", "preReleaseVersion,buildBetaDetail,betaAppReviewSubmission,betaGroups", "limit[betaGroups]", "50")
	if err != nil {
		return nil, err
	}
	more := map[string]thing{}
	for _, x := range a.Included {
		more[x.Type+x.ID] = x
	}
	for _, x := range a.list() {
		b := build{id: x.ID, number: x.str("version"), expires: x.time("expirationDate")}
		b.usable = x.str("processingState") == "VALID" && !x.yes("expired") && x.str("buildAudienceType") != "INTERNAL_ONLY"
		for _, id := range x.ids("preReleaseVersion") {
			b.version = more["preReleaseVersions"+id].str("version")
		}
		for _, id := range x.ids("buildBetaDetail") {
			d := more["buildBetaDetails"+id]
			b.detail, b.external, b.noNotice = id, d.str("externalBuildState"), !d.yes("autoNotifyEnabled")
		}
		for _, id := range x.ids("betaAppReviewSubmission") {
			s := more["betaAppReviewSubmissions"+id]
			b.review, b.submitted = s.str("betaReviewState"), s.time("submittedDate")
			if b.submitted.IsZero() {
				b.submitted = x.time("uploadedDate")
			}
		}
		for _, id := range x.ids("betaGroups") {
			b.public = b.public || id == group
		}
		out = append(out, b)
	}
	return out, nil
}

// next is the build that the public group should get now, or why there is none. The builds are the newest first.
// Every version is reviewed anew, so one a day is enough. Apple takes six builds in a day, and of one version only one at
// a time.
func next(builds []build, at time.Time, now bool) (*build, string) {
	var b *build
	for i := range builds {
		if builds[i].usable {
			b = &builds[i]
			break
		}
	}
	if b == nil {
		return nil, "no build is ready"
	}
	switch b.review {
	case "APPROVED":
		if !b.public {
			return b, ""
		}
		return nil, b.version + " is the newest, and approved"
	case "REJECTED":
		return nil, b.version + " was rejected: App Store Connect says why"
	case "":
	default:
		return nil, b.version + " waits for Apple's review"
	}
	var last *build
	for i := range builds {
		x := &builds[i]
		if x.review == "" {
			continue
		}
		if (x.review == "WAITING_FOR_REVIEW" || x.review == "IN_REVIEW") && (!now || x.version == b.version) {
			return nil, x.version + " waits for Apple's review"
		}
		if last == nil || x.submitted.After(last.submitted) {
			last = x
		}
	}
	if last != nil && !now {
		if last.review == "REJECTED" {
			return nil, last.version + " was rejected: App Store Connect says why. --now sends " + b.version
		}
		if until := last.submitted.Add(pause); at.Before(until) {
			return nil, b.version + " waits until " + until.Local().Format("2006-01-02 15:04") + ", a day after the last one"
		}
	}
	return b, ""
}

func (r *run) all(ctx context.Context) error {
	a, err := r.get(ctx, "/v1/apps", "filter[bundleId]", bundle)
	if err != nil {
		return err
	}
	app := ""
	for _, x := range a.list() {
		if x.str("bundleId") == bundle { // the filter also finds longer ones
			app = x.ID
		}
	}
	if app == "" {
		return errors.New("no app " + bundle)
	}
	a, err = r.get(ctx, "/v1/betaGroups", "filter[app]", app, "limit", "200")
	if err != nil {
		return err
	}
	var g thing
	for _, x := range a.list() {
		if x.str("name") == group && !x.yes("isInternalGroup") {
			g = x
		}
	}
	if g.ID == "" && r.auto {
		return nil
	}
	builds, err := r.builds(ctx, app, g.ID)
	if err != nil {
		return err
	}
	b, why := next(builds, r.at, r.now)
	if b == nil && r.auto {
		return nil
	}
	if b != nil && b.external == "MISSING_EXPORT_COMPLIANCE" {
		return errors.New(b.version + " lacks the answers about encryption")
	}

	// Look at everything first, so that nothing is left half done for want of an address.
	changes, missing, err := r.texts(ctx, app)
	if err != nil {
		return err
	}
	if len(missing) > 0 {
		if r.do {
			return errors.New("missing: " + strings.Join(missing, ", "))
		}
		r.say("missing: %s", strings.Join(missing, ", "))
	}
	if g.ID == "" {
		a, err := r.change(ctx, "make the group "+group+", without a link yet", http.MethodPost, "/v1/betaGroups", m{"data": m{"type": "betaGroups",
			"attributes": m{"name": group, "isInternalGroup": false, "publicLinkEnabled": false, "feedbackEnabled": true}, "relationships": m{"app": to("apps", app)}}})
		if err != nil {
			return err
		}
		g = a.one()
	}
	// On a Mac people should have the app for the Mac. A new group allows it.
	if g.ID == "" || g.yes("iosBuildsAvailableForAppleSiliconMac") {
		if _, err := r.change(ctx, "keep the iPhone app off Macs in "+group, http.MethodPatch, "/v1/betaGroups/"+g.ID, m{"data": m{"type": "betaGroups", "id": g.ID,
			"attributes": m{"iosBuildsAvailableForAppleSiliconMac": false}}}); err != nil {
			return err
		}
	}
	for _, c := range changes {
		if err := c(); err != nil {
			return err
		}
	}
	if b == nil {
		r.say("no build to send: %s", why)
	} else if err := r.send(ctx, g.ID, b, builds); err != nil {
		return err
	}
	return r.link(ctx, g, builds)
}

// texts are the changes to what TestFlight says about the app, and to what its reviewers read.
func (r *run) texts(ctx context.Context, app string) (changes []func() error, missing []string, err error) {
	a, err := r.get(ctx, "/v1/betaAppLocalizations", "filter[app]", app, "limit", "200")
	if err != nil {
		return nil, nil, err
	}
	there, mail := map[string]thing{}, r.env("BETA_FEEDBACK_EMAIL")
	for _, x := range a.list() {
		there[x.str("locale")] = x
		if mail == "" {
			mail = x.str("feedbackEmail")
		}
	}
	if mail == "" {
		missing = append(missing, "BETA_FEEDBACK_EMAIL")
	}
	later := func(what, method, path string, body any) {
		changes = append(changes, func() error { _, err := r.change(ctx, what, method, path, body); return err })
	}
	for _, t := range texts {
		want := m{"description": t.about, "feedbackEmail": mail, "marketingUrl": site + t.path, "privacyPolicyUrl": site + t.path + "privacy/"}
		x, ok := there[t.locale]
		if ok && same(x, want) {
			continue
		}
		if ok {
			later("change the description in "+t.locale, http.MethodPatch, "/v1/betaAppLocalizations/"+x.ID, m{"data": m{"type": "betaAppLocalizations", "id": x.ID, "attributes": want}})
			continue
		}
		want["locale"] = t.locale
		later("add the description in "+t.locale, http.MethodPost, "/v1/betaAppLocalizations", m{"data": m{"type": "betaAppLocalizations", "attributes": want, "relationships": m{"app": to("apps", app)}}})
	}

	a, err = r.get(ctx, "/v1/apps/"+app+"/betaAppReviewDetail")
	if err != nil {
		return nil, nil, err
	}
	detail := a.one()
	want := m{"notes": notes, "demoAccountRequired": false}
	var store thing
	if r.copyContact {
		a, err := r.get(ctx, "/v1/apps/"+app+"/appStoreVersions", "filter[platform]", "IOS", "include", "appStoreReviewDetail", "limit", "20")
		if err != nil {
			return nil, nil, err
		}
		for _, x := range a.Included {
			if x.Type == "appStoreReviewDetails" && x.str("contactPhone") != "" {
				store = x
				break
			}
		}
		if store.ID == "" {
			missing = append(missing, "a contact at the App Store version")
		}
	}
	for _, c := range [][2]string{{"contactFirstName", "BETA_CONTACT_FIRST_NAME"}, {"contactLastName", "BETA_CONTACT_LAST_NAME"}, {"contactPhone", "BETA_CONTACT_PHONE"}, {"contactEmail", "BETA_CONTACT_EMAIL"}} {
		v := r.env(c[1])
		if v == "" {
			v = store.str(c[0])
		}
		if v == "" {
			v = detail.str(c[0])
		}
		if v == "" {
			missing = append(missing, c[1])
		}
		want[c[0]] = v
	}
	if !same(detail, want) {
		// The contact is never printed.
		later("write the notes and the contact for Apple's reviewers", http.MethodPatch, "/v1/betaAppReviewDetails/"+detail.ID, m{"data": m{"type": "betaAppReviewDetails", "id": detail.ID, "attributes": want}})
	}
	return changes, missing, nil
}

func same(x thing, want m) bool {
	for k, v := range want {
		if s, ok := v.(string); ok && strings.TrimSpace(x.str(k)) != strings.TrimSpace(s) || !ok && x.Attributes[k] != v {
			return false
		}
	}
	return true
}

// send gives a build to the group and to Apple's review. It can go on where it was interrupted: the submission comes last.
func (r *run) send(ctx context.Context, group string, b *build, builds []build) error {
	since := ""
	for _, x := range builds {
		if x.public && x.review == "APPROVED" && desk.Older(x.version, b.version) && (since == "" || desk.Older(since, x.version)) {
			since = x.version
		}
	}
	a, err := r.get(ctx, "/v1/builds/"+b.id+"/betaBuildLocalizations", "limit", "50")
	if err != nil {
		return err
	}
	there := map[string]thing{}
	for _, x := range a.list() {
		there[x.str("locale")] = x
	}
	name := b.version + " (" + b.number + ")"
	for _, t := range texts {
		say := t.whatsNew(b.version, since)
		x, ok := there[t.locale]
		if ok && same(x, m{"whatsNew": say}) {
			continue
		}
		if !r.do {
			r.say("--- what to test, %s\n%s\n---", t.locale, say)
		}
		method, path, body := http.MethodPatch, "/v1/betaBuildLocalizations/"+x.ID, m{"type": "betaBuildLocalizations", "id": x.ID, "attributes": m{"whatsNew": say}}
		if !ok {
			method, path = http.MethodPost, "/v1/betaBuildLocalizations"
			body = m{"type": "betaBuildLocalizations", "attributes": m{"whatsNew": say, "locale": t.locale}, "relationships": m{"build": to("builds", b.id)}}
		}
		if _, err := r.change(ctx, "say what to test in "+name+", "+t.locale, method, path, m{"data": body}); err != nil {
			return err
		}
	}
	// Otherwise an approved build stays with us until somebody presses a button.
	if b.noNotice && b.detail != "" {
		if _, err := r.change(ctx, "hand out "+name+" as soon as it is approved", http.MethodPatch, "/v1/buildBetaDetails/"+b.detail, m{"data": m{"type": "buildBetaDetails", "id": b.detail, "attributes": m{"autoNotifyEnabled": true}}}); err != nil {
			return err
		}
	}
	if !b.public {
		if _, err := r.change(ctx, "add "+name+" to the group", http.MethodPost, "/v1/betaGroups/"+group+"/relationships/builds", m{"data": []m{{"type": "builds", "id": b.id}}}); err != nil {
			return err
		}
	}
	if b.review == "" {
		_, err = r.change(ctx, "send "+name+" to Apple's beta review", http.MethodPost, "/v1/betaAppReviewSubmissions", m{"data": m{"type": "betaAppReviewSubmissions", "relationships": m{"build": to("builds", b.id)}}})
	}
	return err
}

// link opens the public link once a build is approved. One that was closed by hand stays closed without --open.
func (r *run) link(ctx context.Context, g thing, builds []build) error {
	if g.yes("publicLinkEnabled") {
		if !r.auto {
			r.say("the link is open: %s", g.str("publicLink"))
		}
		return nil
	}
	if r.auto {
		return nil // to open it is for a person to say
	}
	approved := false
	for _, b := range builds {
		approved = approved || b.public && b.usable && b.review == "APPROVED"
	}
	switch {
	case !approved:
		r.say("the link opens after Apple's approval: run this again then")
		return nil
	case g.str("publicLink") != "" && !r.open:
		r.say("the link was closed by hand; --open opens it again")
		return nil
	}
	a, err := r.change(ctx, fmt.Sprintf("open the public link, for %d testers at most", limit), http.MethodPatch, "/v1/betaGroups/"+g.ID, m{"data": m{"type": "betaGroups", "id": g.ID,
		"attributes": m{"publicLinkEnabled": true, "publicLinkLimitEnabled": true, "publicLinkLimit": limit}}})
	if err == nil && r.do {
		r.say("%s\nPut it into app/words/testflight.txt and both READMEs; app/README.md says what follows.", a.one().str("publicLink"))
	}
	return err
}
