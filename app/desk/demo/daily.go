package demo

import (
	"cmp"
	"context"
	"fmt"
	"slices"
	"time"

	"github.com/leeguooooo/shikigami/app/desk"
)

// report is what a made-up day says: ten matters with what each is about and
// how it ended, the headline, and the texts of the requests.
type report struct {
	matters  [10][3]string
	headline string
	// yes and which are what the user decided, blue what they said to which.
	// late is what they never answered.
	yes, which, blue, live, late string
	// alone is what a session did without asking, and how to undo it.
	alone [2][2]string
}

var reports = map[string]report{
	"zh-Hans": {
		matters: [10][3]string{
			{"八月流水少的 3 笔查清了", "对账", "八月流水少的 3 笔查清了：2 笔是漏推，已经补上，1 笔要供应商给单号"},
			{"导出接口改成每页 50 条", "导出", "导出接口每页从 200 条改成 50 条，大表不再超时"},
			{"月报的截止时间", "月报", "月报的截止时间推到周三"},
			{"登录页在旧手机上点不动", "登录", "旧手机上登录按钮点不动，修好了，对方确认过"},
			{"登录改造上线", "登录", "所有人都换到新的登录页，15:20 发完，没有报错"},
			{"新首页配图", "首页", "新首页的配图定了蓝色那张"},
			{"第 3 笔流水的单号", "对账", "第 3 笔流水还差单号，已经找供应商要"},
			{"修复时区错误", "日历", "跨时区的日程差一天，修好了，夏令时也对"},
			{"图片压缩选型", "图片", "图片压缩比了三种，选了体积小 40% 的那种"},
			{"周末爬山的集合时间", "", "周六 8 点在北门集合"},
		},
		headline: "登录改造上线了，对账还差 1 笔在等供应商给单号",
		yes:      "把登录改造发到生产", which: "新首页用哪张配图", blue: "蓝色", live: "星图 v1.8.2 发到生产", late: "删掉三个月前的测试数据吗",
		alone: [2][2]string{{"把旧的导出任务停掉", "在任务列表里点恢复"}, {"测试环境换成新配置", "换回昨天的那份备份"}},
	},
	"en": {
		matters: [10][3]string{
			{"The 3 missing payments", "Payments", "The 3 missing payments are explained: 2 were skipped and are in now, 1 needs a number from the supplier"},
			{"Export with 50 rows a page", "Export", "The export gives 50 rows a page instead of 200, so large tables no longer time out"},
			{"Due date of the monthly report", "Monthly report", "The monthly report is due on Wednesday now"},
			{"Sign-in page stuck on old phones", "Sign-in", "The sign-in button works on old phones again, which was confirmed"},
			{"New sign-in went live", "Sign-in", "Everybody has the new sign-in page since 15:20, without errors"},
			{"Pictures for the new home page", "Home page", "The new home page gets the blue picture"},
			{"Number of the third payment", "Payments", "The third payment still lacks its number, and the supplier was asked for it"},
			{"Time zone bug", "Calendar", "Events across time zones are no longer a day off, also in summer time"},
			{"Choosing an image compressor", "Pictures", "Of three image compressors the one with 40% smaller files was chosen"},
			{"Where to meet for the hike", "", "Saturday at 8, north gate"},
		},
		headline: "The new sign-in is live; one payment waits for the supplier",
		yes:      "Release the new sign-in to production", which: "Which picture for the home page", blue: "the blue one", live: "Release Starmap v1.8.2 to production", late: "Delete test data older than three months?",
		alone: [2][2]string{{"Paused the old export job", "Resume it in the job list"}, {"Gave the test environment the new settings", "Put back yesterday's copy"}},
	},
	"ja": {
		matters: [10][3]string{
			{"足りない入金 3 件を確認", "入金確認", "足りない入金 3 件の原因が判明。2 件は送信漏れで登録済み、1 件は取引先の番号が必要"},
			{"エクスポートを 1 ページ 50 件に", "エクスポート", "エクスポートを 1 ページ 200 件から 50 件に変更し、大きな表でも時間切れにならない"},
			{"月次レポートの締め切り", "月次レポート", "月次レポートの締め切りを水曜に延期"},
			{"古いスマホでログインできない", "ログイン", "古いスマホでも押せるようにログインボタンを修正し、確認してもらいました"},
			{"新しいログイン画面を公開", "ログイン", "全員が新しいログイン画面に切り替わり、15:20 に完了、エラーなし"},
			{"新トップページの画像", "トップページ", "新トップページの画像は青いほうに決定"},
			{"3 件目の入金番号", "入金確認", "3 件目の入金は番号がまだなく、取引先に問い合わせ中"},
			{"タイムゾーンの不具合", "カレンダー", "時差のある予定が 1 日ずれる不具合を修正し、夏時間も正しく表示"},
			{"画像圧縮の比較", "画像", "画像圧縮を 3 種類比べ、40% 小さくなるものを採用"},
			{"週末ハイキングの集合", "", "土曜 8 時に北門集合"},
		},
		headline: "新しいログイン画面を公開。入金 1 件は取引先の返事待ち",
		yes:      "新しいログイン画面を本番へ出す", which: "トップページの画像はどちらか", blue: "青いほう", live: "スターマップ v1.8.2 を本番へ出す", late: "3 か月より古いテストデータを削除するか",
		alone: [2][2]string{{"古いエクスポート処理を停止", "ジョブ一覧で再開"}, {"テスト環境を新しい設定に変更", "昨日のバックアップに戻す"}},
	},
	"es": {
		matters: [10][3]string{
			{"Los 3 pagos que faltaban", "Pagos", "Aclarados los 3 pagos que faltaban: 2 se habían saltado y ya están, 1 espera un número del proveedor"},
			{"Exportar con 50 filas por página", "Exportación", "La exportación da 50 filas por página en vez de 200 y las tablas grandes ya no se cortan"},
			{"Fecha del informe mensual", "Informe mensual", "El informe mensual se entrega ahora el miércoles"},
			{"El acceso fallaba en móviles viejos", "Acceso", "El botón de acceso vuelve a funcionar en móviles viejos, y está confirmado"},
			{"El nuevo acceso está en marcha", "Acceso", "Todos tienen la nueva página de acceso desde las 15:20, sin errores"},
			{"Imágenes de la nueva portada", "Portada", "La nueva portada lleva la imagen azul"},
			{"Número del tercer pago", "Pagos", "Al tercer pago aún le falta el número, ya pedido al proveedor"},
			{"Error de zona horaria", "Calendario", "Los eventos entre zonas horarias ya no salen un día después, tampoco en horario de verano"},
			{"Elegir un compresor de imágenes", "Imágenes", "De tres compresores de imágenes se eligió el que ahorra un 40%"},
			{"Punto de encuentro de la excursión", "", "Sábado a las 8, puerta norte"},
		},
		headline: "El nuevo acceso está en marcha; un pago espera al proveedor",
		yes:      "Publicar el nuevo acceso en producción", which: "Qué imagen va en la portada", blue: "la azul", live: "Publicar Starmap v1.8.2 en producción", late: "¿Borrar los datos de prueba de hace más de tres meses?",
		alone: [2][2]string{{"Pausó la exportación antigua", "Reanudarla en la lista de tareas"}, {"Puso la configuración nueva en el entorno de pruebas", "Volver a la copia de ayer"}},
	},
}

// Daily has a report for yesterday, a shorter one for every other day of the
// last week but one, and today until now.
func (d *Service) Daily(ctx context.Context, ask desk.DailyAsk) (desk.Daily, error) {
	if err := d.wait(ctx); err != nil {
		return desk.Daily{}, err
	}
	d.mu.Lock()
	defer d.mu.Unlock()
	if ask.By != "" {
		d.split = ask.By
	}
	if ask.Span != "" {
		return d.week(ask.Day)
	}
	x, err := d.daily(ask.Day)
	if ask.Kind == "" || err != nil {
		return x, err
	}
	its := func(x desk.Daily) desk.Daily {
		x.Matters = slices.DeleteFunc(x.Matters, func(k desk.Handled) bool {
			return map[string]string{"project": k.Project, "person": k.Person, "group": k.Room}[ask.Kind] != ask.Key
		})
		return x
	}
	days := map[string]int{}
	for day := range x.Days {
		y, _ := d.daily(day)
		if n := len(its(y).Matters); n > 0 {
			days[day] = n
		}
	}
	x = its(x)
	x.Kind, x.Days, x.Sent, x.Hours = ask.Kind, days, 0, nil
	for _, k := range x.Matters {
		x.Sent += k.Sent
	}
	if ask.Kind != "project" || ask.Key != "starmap" { // the one that all of it is of
		x.Open, x.Decided, x.Lapsed, x.Steps = nil, nil, nil, nil
	}
	x.Meetings = nil
	return x, nil
}

// week is seven days in one, each matter once.
func (d *Service) week(day string) (desk.Daily, error) {
	x, err := d.daily("")
	if err != nil {
		return x, err
	}
	from, err := time.Parse(time.DateOnly, day)
	if err != nil {
		from, _ = time.Parse(time.DateOnly, x.Today)
		from = from.AddDate(0, 0, -6)
	}
	x.Span, x.From, x.To = "week", from.Format(time.DateOnly), min(from.AddDate(0, 0, 6).Format(time.DateOnly), x.Today)
	x.Day, x.Headline, x.Partial, x.Steps, x.Year = x.From, "", false, nil, 0
	x.Matters, x.Sent = nil, 0
	at := map[string]int{}
	for day := x.To; day >= x.From; day = before(day) {
		y, _ := d.daily(day)
		if y.Day != day {
			continue
		}
		x.Sent += y.Sent
		for _, k := range y.Matters {
			i, seen := at[k.Title]
			if !seen {
				i = len(x.Matters)
				at[k.Title], x.Matters = i, append(x.Matters, k)
			}
			x.Matters[i].Told = append([]desk.Told{{Day: day, Text: k.Outcome}}, x.Matters[i].Told...)
		}
	}
	if len(x.Matters) == 0 {
		x.Open, x.Decided, x.Lapsed = nil, nil, nil
	} else {
		x.Headline = reports[d.lang].headline
	}
	return x, nil
}

func before(day string) string {
	at, _ := time.Parse(time.DateOnly, day)
	return at.AddDate(0, 0, -1).Format(time.DateOnly)
}

func (d *Service) daily(day string) (desk.Daily, error) {
	if d.scene == Failed {
		return desk.Daily{}, ErrDown
	}
	now := d.Now().Add(-4 * time.Hour)
	at := func(n int) string { return now.AddDate(0, 0, -n).Format(time.DateOnly) }
	x := desk.Daily{Day: day, Today: at(0), First: at(7), Days: map[string]int{}, Hours: make([]int, 24), Year: review(now), Split: cmp.Or(d.split, "project")}
	if d.scene == Empty || d.scene == NoLark {
		x.Day, x.First, x.Year = x.Today, x.Today, 0
		return x, nil
	}
	left := map[int][]int{0: {3, 9}, 1: {0, 1, 2, 3, 4, 5, 6, 7, 8, 9}, 3: {2}, 4: {1, 5, 7, 8}, 5: {0, 3, 4, 5, 7, 8, 9}, 6: {0, 1, 2, 3, 5, 6}, 7: {4, 7}}
	for n, which := range left {
		x.Days[at(n)] = len(which)
	}
	if x.Days[x.Day] == 0 && x.Day != at(2) && x.Day != x.Today {
		x.Day = at(1)
	}
	n := 0
	for ; at(n) != x.Day; n++ {
	}
	which := left[n]
	if len(which) == 0 {
		return x, nil
	}
	c, r := cast[d.lang], reports[d.lang]
	y, mo, dd := now.AddDate(0, 0, -n).Date()
	clock := func(h, m int) time.Time { return time.Date(y, mo, dd, h, m, 0, 0, now.Location()) }
	who := [10]string{"c1", "c1", "c1", "c4", "c4", "c7", "c10", "", "", "c6"}
	sessions := [10]string{"s1", "s3", "s1", "s4", "s4", "", "s1", "s8", "s7", ""}
	for _, i := range which {
		m := desk.Handled{ID: x.Day + string(rune('a'+i)), Title: r.matters[i][0], Topic: r.matters[i][1], Outcome: r.matters[i][2], Whole: true, Stage: map[int]string{1: "test", 3: "live", 4: "live", 7: "merged"}[i], State: "done", App: desk.Lark, From: clock(9+i%4, 12), To: clock(13+i%5, 40), Sent: 2 + i%5, Session: sessions[i], SessionName: c[sessions[i]]}
		if k := who[i]; k != "" {
			m.Chat, m.Name = k, c[k]
			m.Group = k == "c7"
			if !m.Group {
				m.Who = k
			}
		} else {
			m.App, m.Sent = "", 0
		}
		m.Person = m.Who
		if m.Group {
			m.Room = m.Chat
		}
		if i != 9 {
			m.Project = map[string]string{"s1": "ledger", "s3": "starmap", "s4": "starmap", "s7": "tide-app", "s8": "starmap"}[m.Session]
		}
		switch i {
		case 0:
			m.Where, m.Sent, m.Room = c["c2"], 6, "c2"
		case 6:
			m.State, m.Waits, m.Again = "waits", c["c10"], true
		case 9:
			m.App, m.Life = desk.WeChat, true
		}
		m.Key = m.ID
		switch { // two that were not over that day
		case i == 8 && n == 1:
			m.Ended, m.EndedBy, m.EndedFrom, m.EndedWhy = d.Now().Add(-time.Hour), "session", m.SessionName, m.Outcome
		case i == 6 && n > 3:
			m.Quiet, m.Last = true, m.To
		}
		if over, said := d.over[m.Key]; said && over {
			m.State, m.Quiet, m.Ended, m.EndedBy, m.EndedFrom, m.EndedWhy = "done", false, d.Now(), "user", "", ""
		} else if said {
			m.State, m.Quiet, m.Ended, m.EndedBy = "open", false, time.Time{}, ""
		}
		if !m.Ended.IsZero() {
			m.EndedDay = m.Ended.Add(-4 * time.Hour).Format(time.DateOnly)
		}
		x.Matters = append(x.Matters, m)
	}
	x.Ready, x.Made = true, clock(28, 6)
	x.Hours = []int{1, 0, 0, 0, 0, 0, 0, 0, 1, 4, 7, 5, 2, 3, 8, 9, 6, 4, 3, 0, 2, 3, 1, 0}
	x.Headline = r.matters[which[0]][0]
	switch n {
	case 0:
		x.Partial, x.Made = true, d.Now().Add(-25*time.Minute)
		x.Hours = make([]int, 24)
		x.Hours[now.Add(3*time.Hour).Hour()], x.Hours[now.Add(4*time.Hour).Hour()] = 3, 4
	case 1:
		x.Headline = r.headline
		x.Steps = []desk.Alone{{Text: r.alone[0][0], Undo: r.alone[0][1], At: clock(14, 5), Session: "s4", Name: c["s4"]}, {Text: r.alone[1][0], Undo: r.alone[1][1], At: clock(16, 40), Session: "s4", Name: c["s4"]}}
		x.Open = []desk.Unfinished{{Text: r.live, Waits: "me", Session: "s2", Name: c["s2"], Project: "starmap", Since: clock(17, 0)}}
		x.Lapsed = []desk.Lapsed{{Text: r.late, At: clock(10, 0), Session: "s2", Name: c["s2"]}}
		x.Decided = []desk.Decided{{Text: r.yes, How: "yes", At: clock(15, 2), Session: "s4", Name: c["s4"]}, {Text: r.which, How: "words", Words: r.blue, At: clock(11, 30), Session: "s4", Name: c["s4"]}}
	}
	if n == 1 {
		x.Meetings = []desk.Met{{ID: "r3", Title: "Opening day", At: clock(13, 30), Exact: true, Decided: []string{"Open at nine"}, Tasks: 2, Open: 1}}
	}
	for _, h := range x.Hours {
		x.Sent += h
	}
	return x, nil
}

// review is the year that can be looked back on: from late December on, and in
// January the one before.
func review(now time.Time) int {
	switch {
	case now.Month() == time.December && now.Day() >= 20:
		return now.Year()
	case now.Month() == time.January:
		return now.Year() - 1
	}
	return 0
}

// Year is made up like the rest.
func (d *Service) Year(ctx context.Context, year int) (desk.Year, error) {
	if err := d.wait(ctx); err != nil {
		return desk.Year{}, err
	}
	d.mu.Lock()
	defer d.mu.Unlock()
	if d.scene == Failed {
		return desk.Year{}, ErrDown
	}
	c := cast[d.lang]
	day := func(n int) string { return time.Date(year, 12, n, 0, 0, 0, 0, time.Local).Format(time.DateOnly) }
	x := desk.Year{Year: year, From: day(22), To: day(31), Matters: 87, People: 23, Sent: 1204, Answered: 46, Latest: time.Date(year, 12, 26, 2, 47, 0, 0, time.Local), Days: map[string]int{},
		Top: []desk.Tally{{Name: c["c1"], N: 21}, {Name: c["c4"], N: 14}, {Name: c["c10"], N: 9}}}
	if now := d.Now().Add(-4 * time.Hour); now.Year() == year {
		x.To = now.Format(time.DateOnly)
	}
	for i, n := range []int{7, 11, 16, 9, 5, 0, 12, 10, 13, 6} {
		if n > 0 && day(22+i) <= x.To {
			x.Days[day(22+i)] = n
		}
	}
	x.Busiest.Day, x.Busiest.N = day(24), 16
	x.Sessions = &desk.Sessions{From: fmt.Sprintf("%d-07-17", year), Count: 318, Projects: 27, Months: []int{0, 0, 0, 0, 0, 0, 24, 41, 18, 77, 62, 96}, Latest: time.Date(year, 11, 8, 3, 41, 0, 0, time.Local),
		Top: []desk.Tally{{Name: "starmap", N: 92}, {Name: "ledger", N: 61}, {Name: "tide-app", N: 38}}}
	return x, nil
}
