package desk_test

import (
	"context"
	"errors"
	"slices"
	"testing"

	"github.com/leeguooooo/shikigami/app/desk"
	"github.com/leeguooooo/shikigami/app/desk/demo"
)

func on(t *testing.T, d *demo.Service) bool {
	t.Helper()
	s, err := d.Load(context.Background())
	if err != nil {
		t.Fatal(err)
	}
	return s.Duty[0].On
}

// Whatever step is cut off, before it is done or after: the two are never both
// on call, and what stopped halfway can be brought to an end.
func TestCutOff(t *testing.T) {
	lost := errors.New("lost")
	for _, where := range []string{"from", "to"} {
		for _, do := range []string{"give", "take", "void", "back", "done"} {
			for _, after := range []bool{false, true} {
				for _, refused := range []bool{false, true} {
					from, to := demo.New(demo.Normal, "en"), demo.New(demo.Empty, "en")
					from.Delay, to.Delay = 0, 0
					cut := map[string]*demo.Service{"from": from, "to": to}[where]
					name := where + " " + do
					if after {
						name += " after"
					}
					if refused { // the second cannot, so it goes the way back
						name += " refused"
						to.OnStep = func(s desk.ShiftStep) error {
							if s.Do == "take" {
								return errors.New("failed")
							}
							return nil
						}
					}
					was := cut.OnStep
					// The connection is gone from that step on.
					gone := false
					before := func(s desk.ShiftStep) error {
						if gone || s.Do == do && !after {
							gone = true
							return lost
						}
						if was != nil {
							return was(s)
						}
						return nil
					}
					cut.OnStep = before
					cut.OnStepped = func(s desk.ShiftStep) error {
						if s.Do == do && after {
							gone = true
							return lost
						}
						return nil
					}
					s := desk.ShiftStep{App: desk.Lark, Who: "me", ID: "one", To: &desk.Mac{ID: "to", Name: "To"}}
					_, err := desk.MoveShift(context.Background(), from, to, s)
					a, b := on(t, from), on(t, to)
					switch {
					case a && b:
						t.Fatalf("%s: both on call (%v)", name, err)
					case err == nil && !b:
						t.Errorf("%s: says it moved", name)
					case errors.Is(err, desk.ErrKept) && !a:
						t.Errorf("%s: says it stayed", name)
					}
					// There again, it is brought to an end.
					cut.OnStep, cut.OnStepped = was, nil
					if a || b {
						continue
					}
					if !errors.Is(err, desk.ErrHalfway) {
						t.Errorf("%s: nobody on call, and it says %v", name, err)
					}
					_, err = desk.MoveShift(context.Background(), from, to, s)
					if a, b := on(t, from), on(t, to); a == b {
						t.Errorf("%s: then %v and %v (%v)", name, a, b, err)
					}
				}
			}
		}
	}
}

func TestMissingAreNamed(t *testing.T) {
	from, to := demo.New(demo.Normal, "en"), demo.New(demo.Empty, "en")
	from.Delay, to.Delay, to.Missing = 0, 0, []string{"Team"}
	got, err := desk.MoveShift(context.Background(), from, to, desk.ShiftStep{App: desk.Lark, Who: "me", ID: "one", To: &desk.Mac{ID: "to"}})
	if err != nil || !slices.Equal(got, []string{"Team"}) {
		t.Errorf("%q, %v", got, err)
	}
}
