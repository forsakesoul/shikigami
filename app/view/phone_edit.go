package view

import (
	"context"

	"github.com/egoist/mygo/ui"
	"github.com/leeguooooo/shikigami/app/desk"
)

// Send only one edit at a time. If the Mac asks a question, the normal
// confirmation dialog owns it. Dismissing the dialog never sends a yes.
func (m *Model) phoneEdit(a desk.Action) {
	if m.phoneSaving || m.sending.Peek() || m.question.Peek() != nil {
		return
	}
	service, ok := m.svc.(desk.PhoneEditor)
	if !ok || !m.snap.Peek().PhoneEdit || m.locked.Peek() {
		m.fail(desk.ErrReadOnly)
		return
	}
	epoch := m.phoneEpoch
	m.phoneSaving = true
	go func() {
		q, err := service.EditPhone(context.Background(), a)
		m.post(func() {
			if epoch != m.phoneEpoch {
				return
			}
			m.phoneSaving = false
			if err != nil {
				m.fail(err)
				return
			}
			if q == nil {
				m.editedPhone(a)
				return
			}
			if m.question.Peek() != nil || !m.snap.Peek().PhoneEdit || m.phase.Peek() != ready {
				m.fail(desk.ErrExpired)
				return
			}
			q.PhoneEdit = true
			m.agreed = false
			m.question.Set(q)
		})
	}()
}

func (m *Model) editedPhone(a desk.Action) {
	m.phoneRevision.Update(func(n int) int { return n + 1 })
	if fn := m.T.Done[a.Do]; fn != nil {
		m.say(ui.Toast{Title: fn(a.Name)})
	}
}
