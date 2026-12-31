// Package voice listens to the user and reads to them, with what iOS has of its
// own: no key, no cost, and no sound that is kept or that gets to Go. Languages
// that only Apple's servers understand are used once the user agreed to that.
package voice

import (
	"context"
	"encoding/json"
	"log"
	"runtime"

	"github.com/egoist/mygo"

	"github.com/leeguooooo/shikigami/app/view"
)

// New is nil where there is none: only an iPhone has one so far.
func New() view.Ear {
	if runtime.GOOS != "ios" {
		return nil
	}
	e := &ear{p: mygo.Native("voice"), todo: make(chan func(), 64)}
	go func() {
		for fn := range e.todo {
			fn()
		}
	}()
	e.p.On("heard", func(data []byte) {
		var x struct {
			Run, Turn, Said int
			Text, Over      string
		}
		if json.Unmarshal(data, &x) == nil && x.Run == e.run && e.told != nil {
			e.told(view.Heard{Turn: x.Turn, Text: x.Text, Said: x.Said, Over: x.Over})
		}
	})
	return e
}

type ear struct {
	p    *mygo.NativePlugin
	todo chan func() // one after the other
	run  int
	told func(view.Heard)
}

func (e *ear) do(method string, args map[string]any) {
	e.todo <- func() {
		if err := e.p.Call(context.Background(), method, args, nil); err != nil {
			log.Println("voice:", method, err)
		}
	}
}

func (e *ear) Look(ctx context.Context, lang string) (view.Hearing, error) {
	var x view.Hearing
	err := e.p.Call(ctx, "look", map[string]any{"lang": lang}, &x)
	return x, err
}

func (e *ear) Fetch(ctx context.Context, lang string) error {
	return e.p.Call(ctx, "fetch", map[string]any{"lang": lang}, nil)
}

func (e *ear) Listen(lang string, apple bool, names []string, told func(view.Heard)) {
	e.run++
	e.told = told
	e.do("listen", map[string]any{"run": e.run, "lang": lang, "apple": apple, "names": names})
}

func (e *ear) Fresh(turn int) { e.do("fresh", map[string]any{"turn": turn}) }

func (e *ear) Say(x view.Speech) { e.do("say", speech(x)) }

func (e *ear) Hush() { e.do("hush", nil) }

func (e *ear) Stop(last view.Speech) {
	e.told = nil
	e.do("stop", speech(last))
}

func (e *ear) Settings() { e.do("settings", nil) }

func speech(x view.Speech) map[string]any {
	return map[string]any{"n": x.N, "text": x.Text, "lang": x.Lang, "voice": x.Voice}
}
