package view

import (
	"github.com/leeguooooo/shikigami/app/desk"
	"github.com/leeguooooo/shikigami/app/desk/demo"
	"github.com/leeguooooo/shikigami/app/words"
	"testing"
)

func TestPhoneEditQuestion(t *testing.T) {
	for _, tag := range words.Tags {
		t.Run(tag, func(t *testing.T) {
			b := phone(t, demo.Normal, pageHome, tag, Remote{})
			m := b.m
			for _, op := range []desk.Verb{desk.NoteSet, desk.NoteLink, desk.NotePart, desk.SameThing, desk.SplitThing, desk.ForgetThing} {
				a := desk.Action{Do: op, ID: "t1", Name: "Alex"}
				m.phoneEdit(a)
				b.settle()
				q := m.question.Peek()
				if q == nil || !q.PhoneEdit {
					t.Fatalf("missing question for %s", op)
				}
				w := m.T.PhoneQuestion(a)
				b.has(w.Title(a.Name))
				b.click(m.T.Cancel)
				if m.phoneRevision.Peek() != 0 {
					t.Fatal("cancel applied")
				}
				if _, err := b.d.Thing(t.Context(), "t1"); err != nil {
					t.Fatal(err)
				}
			}
			a := desk.Action{Do: desk.ForgetThing, ID: "t1", Name: "Alex"}
			m.phoneEdit(a)
			b.settle()
			q := m.question.Peek()
			b.click(m.T.PhoneQuestion(a).Yes)
			if _, err := b.d.Thing(t.Context(), "t1"); err == nil || m.phoneRevision.Peek() != 1 {
				t.Fatal("not forgotten")
			}
			if err := b.d.Confirm(t.Context(), q.ID); err == nil {
				t.Fatal("question used twice")
			}
		})
	}
}
