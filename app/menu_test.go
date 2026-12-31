package main

import (
	"strings"
	"testing"
	"time"

	"github.com/egoist/mygo"

	"github.com/leeguooooo/shikigami/app/desk/demo"
	"github.com/leeguooooo/shikigami/app/view"
	"github.com/leeguooooo/shikigami/app/words"
)

func inScene(t *testing.T, scene demo.Scene, tag string) *app {
	todo := make(chan func(), 16)
	d := demo.New(scene, tag)
	d.Delay = 0
	a := &app{t: words.For(tag), demo: d}
	a.m = view.NewModel(d, a.t, func(fn func()) { todo <- fn })
	a.m.Start()
	t.Cleanup(a.m.Stop)
	for wait := 5 * time.Second; ; wait = 200 * time.Millisecond {
		select {
		case fn := <-todo:
			fn()
			continue
		case <-time.After(wait):
		}
		break
	}
	a.shown = a.m.Glance()
	return a
}

func said(items []*mygo.MenuItem) string {
	var out []string
	for _, i := range items {
		x := i.Label
		if i.Type == mygo.MenuItemSeparator {
			x = "-"
		}
		if i.Badge != "" {
			x += " (" + i.Badge + ")"
		}
		if i.Accelerator != "" {
			x += " " + strings.TrimPrefix(i.Accelerator, "CmdOrCtrl+")
		}
		out = append(out, x)
	}
	return strings.Join(out, "\n")
}

// The state comes first, then what mends it, then what waits; nothing takes
// room for a zero.
func TestIconMenu(t *testing.T) {
	tail := "\n休假…\n看值班\n-\n打开式神\n对话 2\n会话 3\n-\n语言 · Language\n设置… ,\n帮助\n-\n退出 Q"
	for scene, want := range map[demo.Scene]string{
		demo.Normal:  "正在值班\n等你决定 (4)\n-\n全部暂停 Shift+P",
		demo.Paused:  "已全部暂停\n等你决定 (4)\n-\n恢复值班 Shift+P",
		demo.Offline: "读不到飞书\n重新登录飞书\n等你决定 (4)\n-\n全部暂停 Shift+P",
	} {
		if got := said(inScene(t, scene, "zh-Hans").iconMenu()); got != want+tail {
			t.Errorf("%s:\n%s", scene, got)
		}
	}
}

func TestTopMenu(t *testing.T) {
	a := inScene(t, demo.Normal, "zh-Hans")
	bar := a.bar()
	if got := said(bar[3].Submenu); !strings.HasPrefix(got, "总览 1\n助手\n对话 2\n会话 3\n人脉 4\n-\n式神日报 5\n待办 6\n日程 7\n记忆\n工具 8\n-\n邮件 9\n抖音\n-\n搜索或跳转… K\n外观") {
		t.Errorf("%s", got)
	}
	if last := bar[len(bar)-1]; last.Role != mygo.RoleHelp || said(last.Submenu) != "使用说明\n更新内容\n反馈问题…\n-\n隐私政策" {
		t.Errorf("%s", said(last.Submenu))
	}
}
