package view

import (
	"testing"
	"time"

	"github.com/egoist/mygo/ui"

	"github.com/leeguooooo/shikigami/app/desk"
	"github.com/leeguooooo/shikigami/app/desk/demo"
)

func TestRowsSayWhatBecameOfTheLastMessage(t *testing.T) {
	b := open(t, demo.Normal, pageChats)
	b.speak("en")
	b.settle()
	for id, want := range map[string]string{
		"c4": "Answered: Got the contract, I'll read it and get back to you",
		"c5": "Not answered: Only letting you know",
		"c6": "Needs you: Asks what time on Saturday",
		"c7": "Not answered: Picture or file, look yourself",
		"c3": "You: Tests are running, results before noon", // a session has it, and tells no reason
	} {
		got, ink := b.m.lastLine(b.m.chatOf(id))
		if got != want {
			t.Errorf("%s: %q, want %q", id, got, want)
		}
		if (ink == amber) != (id == "c6" || id == "c7") {
			t.Errorf("%s: only what the user has to see to is amber", id)
		}
	}
	// Somebody wrote after that: it is not about the last message any more.
	c := b.m.chatOf("c5")
	e := *c.Ending
	e.At = e.At.Add(-time.Hour)
	c.Ending = &e
	if got, _ := b.m.lastLine(c); got != "The new icons are in the folder" {
		t.Error(got)
	}
}

// at is a spot on the row of a chat that has nothing else to press.
func (b *bench) at(id string) ui.Point {
	b.Helper()
	r, ok := b.tt.Find(b.m.chatOf(id).Name)
	if !ok {
		b.Fatal("no row of " + id)
	}
	return ui.Point{X: r.X + r.W/2, Y: r.Y + r.H/2}
}

func TestOnePressShowsTheStepsAndTwoOpenTheChat(t *testing.T) {
	b := open(t, demo.Normal, pageChats)
	b.m.Demo = true // it says what it would open
	b.speak("en")
	b.settle()
	p := b.at("c5")
	b.tt.ClickAt(p)
	b.settle()
	for _, x := range []string{"Theo Lindqvist: I'll finish the icons today", "A reply was begun", "No answer needed, nothing was sent: Only letting you know", "Should be answered"} {
		if !b.tt.HasExactText(x) {
			t.Errorf("missing: %q in %q", x, b.tt.Texts())
		}
	}
	b.tt.ClickAt(p)
	b.settle()
	if b.tt.HasText("A reply was begun") {
		t.Error("a second press folds it")
	}
	for i := 1; i <= 2; i++ {
		b.tt.PressButton(p, 0, i)
		b.tt.ReleaseButton(p, 0)
	}
	b.settle()
	if b.m.unrolled.Peek() != "" || !b.tt.HasText(b.m.T.DemoOpen) {
		t.Error("two presses open the chat and leave the row as it was", b.m.unrolled.Peek())
	}
}

func TestTheIconOpensTheChatAtOnce(t *testing.T) {
	b := open(t, demo.Normal, pageChats)
	b.m.Demo = true
	b.speak("en")
	b.settle()
	c := b.m.chatOf("c5")
	b.tt.MoveTo(b.at("c5"))
	b.click(b.m.T.OpenChat[c.App] + " " + c.Name)
	b.settle()
	if b.m.unrolled.Peek() != "" || !b.tt.HasText(b.m.T.DemoOpen) {
		t.Error("the icon opens the chat and nothing else", b.m.unrolled.Peek())
	}
}

func TestAnAnswerAfterAll(t *testing.T) {
	b := open(t, demo.Normal, pageChats)
	b.speak("en")
	b.settle()
	b.tt.ClickAt(b.at("c5"))
	b.settle()
	b.click("Should be answered " + b.m.chatOf("c5").Name)
	b.settle()
	if b.m.spot.Peek() != spotWaits {
		t.Error("the draft is among those that wait")
	}
}

func TestAPhoneSaysTheOutcomeOnly(t *testing.T) {
	b := phone(t, demo.Normal, pageChats, "en", Remote{})
	c := desk.Chat{ID: "x", App: desk.Slack, State: desk.Covered, Ending: &desk.Ending{Is: desk.EndQuiet, At: time.Now()}}
	for is, want := range map[desk.EndKind]string{desk.EndQuiet: "Not answered", desk.EndTrouble: "Not answered", desk.EndSent: "Answered", desk.EndYou: "Needs you"} {
		c.Ending.Is = is
		if got, _ := b.m.ended(c); got != want {
			t.Errorf("%s: %q", is, got)
		}
	}
}
