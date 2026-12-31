package view

import (
	"context"
	"encoding/json"
	"os"
	"slices"
	"sync"
	"testing"

	"github.com/egoist/mygo/ui"

	"github.com/leeguooooo/shikigami/app/desk"
	"github.com/leeguooooo/shikigami/app/desk/demo"
	"github.com/leeguooooo/shikigami/app/pair"
	"github.com/leeguooooo/shikigami/app/words"
)

// macs are other ones made up, each with a service of its own.
type macs struct {
	mu     sync.Mutex
	m      *Model
	list   []pair.Other
	there  map[string]*demo.Service
	ended  int
	links  []string
	sure   bool
	more   []string
	answer chan error
}

func (x *macs) List() ([]pair.Other, error) {
	x.mu.Lock()
	defer x.mu.Unlock()
	return slices.Clone(x.list), nil
}

func (x *macs) edit(fn func()) error {
	x.mu.Lock()
	fn()
	x.mu.Unlock()
	x.m.MacsChanged()
	return nil
}

func (x *macs) Pair(ctx context.Context, link string, code func(string), sure <-chan struct{}) error {
	x.links = append(x.links, link)
	code("123456")
	select {
	case <-sure:
		x.sure = true
	case <-ctx.Done():
		return ctx.Err()
	case err := <-x.answer:
		return err
	}
	return x.edit(func() { x.list = append(x.list, pair.Other{ID: "new", Name: "Kontor"}) })
}

func (x *macs) More(id string) error { x.more = append(x.more, id); return nil }

func (x *macs) Rename(id, name string) error {
	return x.edit(func() {
		for i := range x.list {
			if x.list[i].ID == id {
				x.list[i].Alias = name
			}
		}
	})
}

func (x *macs) Saw(id string, on map[string]json.RawMessage) {
	x.mu.Lock()
	defer x.mu.Unlock()
	for i := range x.list {
		if x.list[i].ID == id {
			x.list[i].On = on
		}
	}
}

func (x *macs) Owe(id string, stop []string) error {
	return x.edit(func() {
		for i := range x.list {
			if x.list[i].ID == id {
				x.list[i].Stop = stop
			}
		}
	})
}

func (x *macs) Part(id string) error {
	return x.edit(func() { x.list = slices.DeleteFunc(x.list, func(o pair.Other) bool { return o.ID == id }) })
}

// several opens the app of a Mac with others, in these scenes.
func several(t *testing.T, here demo.Scene, tag string, others ...demo.Scene) (*bench, *macs) {
	b := &bench{T: t, d: demo.New(here, tag), todo: make(chan func(), 256)}
	b.d.Delay, b.d.Mac = 0, "mac-here"
	b.m = NewModel(b.d, words.For(tag), func(fn func()) { b.todo <- fn })
	x := &macs{m: b.m, there: map[string]*demo.Service{}, answer: make(chan error)}
	p := &phones{m: b.m, now: pair.Status{Name: "Laptop", Phones: []pair.Phone{{Key: "p", Name: "Phone"}}}}
	for i, scene := range others {
		id := []string{"a", "b"}[i]
		x.list = append(x.list, pair.Other{ID: id, Name: []string{"Studio", "Office"}[i], Key: "k" + id, Seen: b.m.now.Peek(), On: map[string]json.RawMessage{"lark me": json.RawMessage(`{"All":false,"Targets":[{"Chat":"lin","Name":"Lin"},{"Chat":"ops","Name":"Release"}]}`)}})
		x.there[id] = demo.New(scene, tag)
		x.there[id].Delay, x.there[id].Mac = 0, "mac-"+id
		p.now.Phones = append(p.now.Phones, pair.Phone{Key: "k" + id, Name: "again " + id, Mac: true})
	}
	b.m.Phones, b.m.Macs = p, x
	b.m.Reach = func(id string) (desk.Service, func()) {
		if x.there[id] == nil {
			x.there[id] = demo.New(demo.Normal, tag)
		}
		return x.there[id], func() { x.ended++ }
	}
	b.tt = ui.NewTester(b.m.Main, 1080, 2000)
	b.m.Start()
	b.m.Front(true)
	b.m.Linked()
	b.m.MacsChanged()
	t.Cleanup(func() { b.m.letGo(); b.m.Stop(); b.tt.Close() })
	b.settle()
	return b, x
}

// Somebody with one Mac sees nothing new but the line in the settings.
func TestOneMac(t *testing.T) {
	b, _ := several(t, demo.Normal, "zh-Hans")
	if b.tt.HasText("Laptop") {
		t.Errorf("a choice of one: %q", b.tt.Texts())
	}
	b.click("设置")
	b.click(b.m.T.Shelves.Names[setDevices])
	b.has("连接另一台 Mac")
	b.has("Phone")
	if b.tt.HasText("Laptop") {
		t.Error("this Mac in a list of one")
	}
}

func TestLookAtAnother(t *testing.T) {
	b, x := several(t, demo.Empty, "zh-Hans", demo.Normal)
	b.click("Laptop")
	b.click("Studio")
	b.has("现在看的是「Studio」，点的都算在那台上")
	b.has(b.m.T.Macs.ElsewhereSub)
	for _, page := range []string{b.m.T.Sessions2, b.m.T.People, b.m.T.Tools.Title} {
		if b.tt.HasExactText(page) {
			t.Errorf("%s of another Mac", page)
		}
	}
	if err := b.tt.Click(b.m.T.OpenSession); err == nil {
		t.Error("opens a session on a screen that nobody sees")
	}
	// The language is that of the whole app.
	chosen := ""
	b.m.Choose = func(tag string) { chosen = tag }
	b.click("简体中文")
	b.click("English")
	if chosen != "en" {
		t.Errorf("chose %q", chosen)
	}
	// What is clicked happens there, and only there.
	b.click("全部暂停")
	there := b.m.fars["a"].m
	if !there.snap.Peek().Paused || b.m.snap.Peek().Paused {
		t.Fatalf("there %v, here %v", there.snap.Peek().Paused, b.m.snap.Peek().Paused)
	}
	// The menus are those of this Mac, and lead back to it.
	b.m.Go(pageSettings)
	b.settle()
	if b.m.showing.Peek() != "" || b.tt.HasText("现在看的是「Studio」，点的都算在那台上") {
		t.Fatal("still over there")
	}
	// Disconnected while it shows, this one shows.
	b.m.see("a")
	b.settle()
	_ = x.Part("a")
	b.settle()
	if b.m.showing.Peek() != "" || len(b.m.fars) != 0 || x.ended != 1 {
		t.Errorf("showing %q, %d there, %d ended", b.m.showing.Peek(), len(b.m.fars), x.ended)
	}
}

// On standby there is nothing to pause, and it says who is on call.
func TestStandby(t *testing.T) {
	b, _ := several(t, demo.Normal, "zh-Hans", demo.Empty)
	f := b.m.fars["a"].m
	if !ui.Untrack(f.standby) {
		t.Fatal("the empty scene is no standby")
	}
	b.m.see("a")
	b.settle()
	b.has("「Laptop」正在值班，这台没有回复消息")
	if err := b.tt.Click("全部暂停"); err == nil {
		t.Error("a button to pause what does nothing")
	}
}

func TestTwoOnDuty(t *testing.T) {
	b, x := several(t, demo.Normal, "zh-Hans", demo.Normal)
	b.has("两台都在值班，接的是同一个飞书账号")
	b.click("设置")
	b.has("两台都在值班，接的是同一个飞书账号")
	x.there["a"].Show(demo.Paused)
	b.settle()
	if b.tt.HasText("两台都在值班，接的是同一个飞书账号") {
		t.Error("one is paused")
	}
}

func TestDevices(t *testing.T) {
	b, x := several(t, demo.Normal, "zh-Hans", demo.Paused, demo.Failed)
	b.turn(setDevices)
	b.has("Studio")
	b.has("Office")
	if b.tt.HasText("again a") {
		t.Error("a Mac is there twice")
	}
	if err := b.tt.Click("切过去 Office"); err == nil {
		t.Error("switched to one that does not answer")
	}
	if got := ui.Untrack(func() string { return b.m.stand(x.list[1]) }); got == "" || !b.tt.HasText(got) {
		t.Errorf("says %q; shown: %q", got, b.tt.Texts())
	}
	b.click("改名 Studio")
	b.click("名字")
	b.tt.Type(" 2")
	b.click("保存")
	if x.list[0].Alias == "" || !b.tt.HasText(x.list[0].Alias) {
		t.Errorf("%+v, shown: %q", x.list[0], b.tt.Texts())
	}
	b.click("断开 Office")
	if len(x.list) != 1 {
		t.Errorf("%+v", x.list)
	}
}

// Nothing is connected before the user said here too that the numbers agree.
func TestConnectAMac(t *testing.T) {
	was := readCopy
	t.Cleanup(func() { readCopy = was })
	readCopy = func() string { return aLink }
	b, x := several(t, demo.Normal, "zh-Hans")
	b.turn(setDevices)
	b.click("粘贴链接")
	b.has("123 456")
	b.click("取消")
	if x.sure || len(x.list) != 0 {
		t.Fatal("connected without a yes")
	}
	b.click("粘贴链接")
	x.answer <- pair.ErrRefused
	b.settle()
	b.has(b.m.T.Macs.Refused)
	b.click("粘贴链接")
	b.click("数字一致")
	b.has("已连接「Kontor」")
	// That the numbers agree gives nothing away here. It is asked, once that Mac
	// is on the list.
	p := b.m.Phones.(*phones)
	if b.tt.HasText(b.m.T.Macs.AllSub) {
		t.Error("asked about a Mac that is not there yet")
	}
	_ = x.edit(func() { x.list[0].Key = "knew" })
	now := p.Status()
	now.Phones = append(slices.Clone(now.Phones), pair.Phone{Key: "knew", Name: "Kontor", Mac: true})
	p.set(now)
	b.settle()
	b.has(b.m.T.Macs.AllAsk("Kontor"))
	b.click("取消")
	b.settle()
	if now := p.Status().Phones; now[len(now)-1].All() || b.tt.HasText(b.m.T.Macs.AllSub) {
		t.Errorf("%+v", now)
	}
	if !x.sure || len(x.list) != 1 || b.m.fars["new"] == nil {
		t.Errorf("sure %v, %+v", x.sure, x.list)
	}
	readCopy = func() string { return "hello" }
	b.click("粘贴链接")
	b.has(b.m.T.Macs.ConnectSub)
	if len(x.links) != 3 {
		t.Errorf("tried %q", x.links)
	}
}

// Behind other windows the connections end after a while.
func TestLetGo(t *testing.T) {
	b, x := several(t, demo.Normal, "zh-Hans", demo.Normal)
	b.m.Front(false)
	b.m.Front(true)
	if x.ended != 0 {
		t.Error("let go while the user looks")
	}
	b.m.letGo()
	b.settle()
	if x.ended != 1 || b.m.fars["a"].m.phase.Peek() == failed {
		t.Errorf("%d ended", x.ended)
	}
	b.m.Front(true)
	b.settle()
	if b.m.fars["a"].m.phase.Peek() != ready {
		t.Error("not back")
	}
}

func TestMacsInEveryLanguage(t *testing.T) {
	dir := os.Getenv("SHIKIGAMI_MACS_SHOTS")
	for _, tag := range words.Tags {
		for _, scene := range []demo.Scene{demo.Normal, demo.Empty, demo.Failed} {
			for _, page := range farPages {
				t.Run(tag+"/"+string(scene)+"/"+page, func(t *testing.T) {
					b, _ := several(t, demo.Normal, tag, scene)
					b.m.see("a")
					b.m.fars["a"].m.Go(page)
					b.settle()
					if b.m.showing.Peek() != "a" {
						t.Fatal("went back")
					}
					if u := b.tt.Untracked(); len(u) > 0 {
						t.Errorf("read once and never again: %v", u)
					}
					if dir != "" {
						shoot(t, dir+"/far-"+tag+"-"+string(scene)+"-"+page+".png", b.tt.Image())
					}
					b.m.Go(pageSettings)
					b.settle()
					if u := b.tt.Untracked(); len(u) > 0 {
						t.Errorf("in the settings: %v", u)
					}
					if tag != "zh-Hans" {
						if f := b.foreign(tag); len(f) > 0 {
							t.Errorf("in Chinese: %q", f)
						}
					}
					if dir != "" {
						shoot(t, dir+"/settings-"+tag+"-"+string(scene)+".png", b.tt.Image())
					}
				})
			}
		}
	}
}
