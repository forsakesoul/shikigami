package demo

import "github.com/leeguooooo/shikigami/app/desk"

// spent is what the AI was asked in the background, made up.
func spent() *desk.AISpent {
	of := func(what string, n, tokens, unknown int, with ...string) desk.AIFor {
		return desk.AIFor{AISum: desk.AISum{N: n, Tokens: tokens, Unknown: unknown}, For: what, With: with}
	}
	x := &desk.AISpent{Week: []desk.AIFor{of("reply", 64, 742_000, 2, "Claude Code"), of("daily", 21, 203_000, 0, small["claude"]), of("dates", 48, 96_000, 0, small["claude"], "Claude Code"), of("mail", 9, 58_400, 0, small["claude"])}}
	x.Today.AISum, x.Today.Top = desk.AISum{N: 17, Tokens: 124_000}, "reply"
	return x
}
