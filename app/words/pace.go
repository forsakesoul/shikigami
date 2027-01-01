package words

// Pace is when a new version is installed, and what happens then.
type Pace struct {
	When string
	// Whens are: as they come out, and once they have been out for a while.
	Whens [2]string
	// Subs say what each of them means.
	Subs [2]string
	// Wait stands beside a newer version that is not old enough yet.
	Wait              string
	Reopen, ReopenSub string
	// Stay stands beside an installed version that the user wants to open.
	Stay string
	// Coming is above what is not installed yet, News leads there, and More to
	// what a card has no room for.
	Coming, News, More string
}

var paceEn = Pace{
	When: "When to update", Whens: [2]string{"As they come out", "Play it safe"},
	Subs:   [2]string{"A new version is installed within a few hours of its release.", "A version is installed once it has been out for 3 days and was not taken back. Repairs of serious problems do not wait."},
	Wait:   "It installs itself 3 days after its release. Press Update to have it now",
	Reopen: "Reopen by itself afterwards", ReopenSub: "When nobody is using the app, and on the same page. If this is off, new versions are still downloaded and installed, and you press Reopen when it suits you.",
	Stay: "Reopen when it suits you", Coming: "Not installed yet", News: "What is new", More: "Show all",
}

var paceZh = Pace{
	When: "什么时候更新", Whens: [2]string{"一发布就更新", "稳一点"},
	Subs:   [2]string{"新版发布后几小时内自动装上。", "发布满 3 天、没有撤回的版本才装。严重问题的修复不等，马上装。"},
	Wait:   "发布满 3 天后自动装，想现在就装，点「更新」",
	Reopen: "装好后自动重开", ReopenSub: "趁你不用的时候重开，还是回到原来那一页。关掉后照样在后台下载和安装，什么时候重新打开由你定。",
	Stay: "什么时候重新打开由你定", Coming: "还没装的", News: "新版多了什么", More: "全部显示",
}

var paceJa = Pace{
	When: "更新する時期", Whens: [2]string{"公開されたらすぐ", "慎重に"},
	Subs:   [2]string{"新しい版は、公開から数時間以内に自動で入ります。", "公開から 3 日たち、取り下げられていない版だけを入れます。重大な問題の修正は待たずに入れます。"},
	Wait:   "公開から 3 日たつと自動で入ります。今すぐ入れるには「更新」を押してください",
	Reopen: "インストール後に自動で開き直す", ReopenSub: "使っていないときに開き直し、同じページに戻ります。オフにしても裏でダウンロードとインストールは続き、開き直す時期は自分で決められます。",
	Stay: "都合のよいときに開き直してください", Coming: "まだ入っていない版", News: "新しい点", More: "すべて表示",
}

var paceEs = Pace{
	When: "Cuándo actualizar", Whens: [2]string{"Al publicarse", "Con calma"},
	Subs:   [2]string{"Una versión nueva se instala a las pocas horas de publicarse.", "Una versión se instala cuando lleva 3 días publicada y no se ha retirado. Los arreglos de problemas graves no esperan."},
	Wait:   "Se instala sola a los 3 días de publicarse. Pulsa Actualizar para tenerla ya",
	Reopen: "Reabrir sola después", ReopenSub: "Cuando nadie usa la app, y en la misma página. Si está desactivado, las versiones nuevas se descargan e instalan igual, y tú pulsas Reabrir cuando te venga bien.",
	Stay: "Reábrela cuando te venga bien", Coming: "Aún sin instalar", News: "Novedades", More: "Ver todo",
}
