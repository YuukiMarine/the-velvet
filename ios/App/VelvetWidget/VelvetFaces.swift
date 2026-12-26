import SwiftUI

/// 主屏组件的版面（第 38 批 hh 整个重排，逐坐标对位安卓的 VelvetFaces.java / VelvetMonthFace.java）。
///
/// 【一套骨架】主角（几号、连续几天、2/5）直接写在底上，要细看的收进一张纸里——五套皮肤都是这个层次，
/// 换皮只换纸的样子、字块和颜色（都在 Pen / Skin）。最小的字 11 格，正经内容 12.5 格起。
///
/// 【尺寸】先按基准（中号 340 × 160、小号 155 × 155）等比放到最大，多出来的那一边交给版面自己伸。
/// iPhone 和 iPad 的中号从 305 × 141 到 364 × 170 都有，不能按死比例画。
enum Face {

    /// 一格有多大
    static func unit(_ w: CGFloat, _ h: CGFloat, square: Bool = false) -> CGFloat {
        square ? min(w, h) / 155 : min(w / 340, h / 160)
    }

    static func weekday(_ ymd: (y: Int, m: Int, d: Int)) -> String {
        "周" + MonthLayout.week[MonthLayout.weekday(ymd.y, ymd.m, ymd.d)]
    }

    private static func streakLine(_ d: VelvetSnapshot) -> String { d.streakPending ? "今天待续" : "连续 \(d.streak) 天" }

    /// 倒计时的说法
    private static func leftText(_ days: Int) -> String { days < 0 ? "已过期" : days == 0 ? "就是今天" : "剩 \(days) 天" }

    private static func pct(_ d: VelvetSnapshot) -> Double {
        d.todosTotal > 0 ? Double(d.todosDone) * 100 / Double(d.todosTotal) : 0
    }

    /// 读屏念的那一句：和画面一样，只有数字（清单也不念标题）
    static func spoken(_ d: VelvetSnapshot, tarot: Bool = false, streak: Bool = true) -> String {
        guard d.present else { return "打开一次靛蓝色房间，今天的进度就会出现在这里" }
        let ymd = d.ymd
        var t = "\(ymd.m) 月 \(ymd.d) 日，" + weekday(ymd)
        if tarot { return t + (d.drawn ? "，今天的牌：" + (d.tarotName ?? "") + (d.tarotReversed ? "逆位" : "") : "，今天还没抽牌") }
        t += d.todosTotal > 0 ? "，今日任务 \(d.todosDone)/\(d.todosTotal)" : "，" + d.nothing
        if streak, !d.streakPending { t += "，连续记录 \(d.streak) 天" }
        return t
    }

    // ── 还没写过快照 ────────────────────────────────────────────────

    private static func notSynced(_ p: Pen) {
        let s = p.s
        p.backdrop(104, p.H * 0.34)
        let base = p.H / 2
        let a = p.label(min(17, p.W / 11), s.onBg), b = p.note(min(12.5, p.W / 15), s.onBgSoft)
        p.mid("打开一次靛蓝色房间", p.W / 2, base, a)
        p.mid("今天的进度就会出现在这里", p.W / 2, base + a.size + 5, b)
    }

    // ── 今日 ────────────────────────────────────────────────────────

    /// 左边今天的牌；右边上面是几号，下面一张纸：任务走到哪、最近记得怎么样
    static func daily(_ ctx: inout GraphicsContext, _ d: VelvetSnapshot, art: UIImage?, _ w: CGFloat, _ h: CGFloat) {
        let s = Skin.of(d), p = Pen(ctx, s, unit: unit(w, h), w, h)
        guard d.present else { notSynced(p); return }
        let W = p.W, H = p.H, extra = H - 160
        let ch = min(min(H - 27, 133 + extra * 0.5), W * 0.36 / 0.625), cw = ch * 0.625
        let cx: CGFloat = s.kind == .p3 ? 12 : 14, cy = (H - ch) / 2 - 1, lx = cx + cw + 15, rx = W - 14
        let ymd = d.ymd
        let size = 46 + min(16, extra * 0.16), base = 14 + size * 0.74 + min(8, extra * 0.08)
        // 底纹那个英文月份让开「几月 / 周几」，从它们右边开始
        p.backdrop(cx + cw * 0.96, base + 5, ghost: d.monthEn, lx + p.bigWidth(String(ymd.d), size) + 48, base + 1, 44)
        // 红的：右上角空着的那块画天边一排楼，楼脚正好踩在纸上
        if s.kind == .p5 { p.town(max(W * 0.66, lx + p.bigWidth(String(ymd.d), size) + 52), base + 12) }
        p.card(d, art, cx, cy, cw, ch)

        // 几号
        let nx = p.big(String(ymd.d), lx, base, size, s.hero) + 10
        p.left("\(ymd.m) 月", nx, base - size * 0.42, p.label(13, s.onBg))
        p.left(weekday(ymd), nx, base - 1.5, p.label(13, s.onBgSoft))
        p.fortune(d, rx, base - size * 0.36, 13)

        // 纸
        let l = lx - 2, t = base + 11, r = W - 11, b = H - 12, x0 = l + 14, x1 = r - 13
        p.sheet(l, t, r, b)
        let g = max(0, min(9, (b - t - 90) * 0.1))
        var y = t + 19 + g
        if d.todosTotal > 0 {
            p.left("今日任务", x0, y, p.label(12.5, s.ink))
            p.right("\(d.todosDone)/\(d.todosTotal)", x1, y + 0.8, p.num(17, s.accentInk))
            p.bar(x0, y + 7, x1 - x0, 8, pct(d))
            y += 15
        } else {
            p.left(d.nothing, x0, y, p.label(12.5, s.ink))
        }
        y += 18 + g
        let (rows, cols) = Pen.heatShape(x1 - x0, b - 15 - y)
        p.left(rows * cols == 28 ? "近四周" : "近两周", x0, y, p.note(11.5, s.soft))
        p.right(streakLine(d), x1, y, p.label(11.5, s.ink))
        p.heat(d.heat, x0 - 1, y + 6, x1 + 1, b - 9, rows, cols)
    }

    // ── 征途 ────────────────────────────────────────────────────────

    /// 顶上一行小字：日期、名片状态、月相
    private static func meta(_ p: Pen, _ d: VelvetSnapshot) {
        let s = p.s, base: CGFloat = 24.5, ymd = d.ymd
        var ex = p.left("\(ymd.m) 月 \(ymd.d) 日", 15, base, p.label(12, s.onBg))
        ex = p.left(weekday(ymd), ex + 6, base, p.label(12, s.onBgSoft))
        var mx = p.W - 15
        if !d.moonName.isEmpty {
            let m = p.label(11.5, s.onBgSoft)
            mx = p.right(p.fit(d.moonName, m, 62), mx, base, m) - 5
            p.moon(d.moonPhase, mx - 6, base - 4.2, 6)
            mx -= 14
        }
        if let st = d.status {
            let f = p.user(11, s.onBg), room = mx - ex - 34
            if room > 24 {
                let t = p.fit(st.emoji + " " + st.label, f, room)
                let w = p.width(t, f) + 14, x = ex + 10
                let plate = s.mono ? Ink.white.alpha(0.16) : s.bg.mix(s.onBg, s.dark || s.kind == .p5 || s.kind == .p3 ? 0.22 : 0.09)
                p.fill(p.plate(x, base - 13.2, x + w, base + 4.6, 29), plate)
                p.left(t, x + 7, base - 0.3, f)
            }
        }
    }

    /// 左：连续几天；中：今天的牌；右：宣告卡
    static func journey(_ ctx: inout GraphicsContext, _ d: VelvetSnapshot, art: UIImage?, _ w: CGFloat, _ h: CGFloat) {
        let s = Skin.of(d), p = Pen(ctx, s, unit: unit(w, h), w, h)
        guard d.present else { notSynced(p); return }
        let W = p.W, H = p.H, extra = H - 160, top: CGFloat = 36, bot = H - 12
        p.backdrop(112, top - 4)
        meta(p, d)

        // 连续几天
        let colL: CGFloat = 15, colR: CGFloat = 110, hy = bot - min(38, 31 + extra * 0.2)
        let num = String(d.streak), tail = p.label(13.5, s.onBg), unitW = p.width("天", tail) + 6
        var size: CGFloat = 58
        while size > 30, p.bigWidth(num, size) + unitW > colR - colL { size -= 2 }
        let nb = (top + hy) / 2 - 8 + size * 0.36
        p.left("天", p.big(num, colL, nb, size, s.hero) + 6, nb - 0.5, tail)
        p.left(d.streakPending ? "今天待续" : "连续记录", colL, nb + (s.kind == .p5 ? 20.5 : 17), p.note(11.5, s.onBgSoft))
        p.heat(d.heat, colL - 1, hy, colR, bot, 2, 7, onBg: true)

        // 今天的牌
        let ch = bot - top - 1, cw = ch * 0.625, cx: CGFloat = 124
        p.card(d, art, cx, top, cw, ch)
        p.fortune(d, cx + cw + 5, top + 11, 11.5)

        // 宣告卡
        let l = cx + cw + 13, r = W - 11
        p.sheet(l, top, r, bot)
        cardPanel(p, d, l + 13, top, r - 12, bot)
    }

    private static func cardPanel(_ p: Pen, _ d: VelvetSnapshot, _ x0: CGFloat, _ t: CGFloat, _ x1: CGFloat, _ b: CGFloat) {
        let s = p.s, w = x1 - x0
        guard d.hasCard else {
            let a = p.label(13, s.ink), n = p.note(11, s.soft)
            p.left(p.pick(a, w, "还没有宣告卡", "没有宣告卡"), x0, t + 21, a)
            p.left(p.pick(n, w, "立一个倒计时或目标", "立一个倒计时"), x0, t + 37, n)
            if d.todosTotal > 0 {
                p.left("今日任务", x0, b - 22, p.label(11.5, s.ink))
                p.right("\(d.todosDone)/\(d.todosTotal)", x1, b - 21.5, p.num(16, s.accentInk))
                p.bar(x0, b - 15, w, 7, pct(d))
            } else {
                p.left(d.nothing, x0, b - 14, p.label(11.5, s.ink))
            }
            return
        }
        let countdown = d.cardMode == "deadline" ? d.cardDaysLeft : nil
        p.left("宣告卡", x0, t + 18, p.note(11, s.soft))
        if countdown == nil, let n = d.cardDaysLeft {
            let q = p.label(11, n <= 2 ? s.urgent : s.ink)
            p.right(p.pick(q, w - 38, leftText(n)), x1, t + 18, q)
        }
        let tp = p.user(14, s.ink), lines = p.two(d.cardTitle ?? "", tp, w)
        let gap = max(0, min(8, (b - t - 112) * 0.12))
        p.left(lines.0, x0, t + 36 + gap, tp)
        if let second = lines.1 { p.left(second, x0, t + 53 + gap, tp) }
        let rb = b - 23, big: CGFloat = 28
        if let n = countdown {
            if n > 0 {
                let e = p.left(String(n), x0, rb, p.num(big, s.accentInk))
                p.left("天后", e + 4, rb - 0.5, p.label(12.5, s.ink))
            } else { p.left(n < 0 ? "已过期" : "就是今天", x0, rb - 2, p.label(18, n < 0 ? s.soft : s.urgent)) }
        } else {
            let e = p.left(String(d.cardPercent), x0, rb, p.num(big, s.accentInk))
            p.left("%", e + 2.5, rb - 0.5, p.label(14, s.accentInk))
        }
        p.bar(x0, b - 16.5, w, 7.5, Double(d.cardPercent))
    }

    // ── 清单 ────────────────────────────────────────────────────────
    // 唯一把任务标题摆上桌面的组件（其余只出数字）：显示具体任务是用户点名要的，组件描述里写明了会显示标题。

    static func agenda(_ ctx: inout GraphicsContext, _ d: VelvetSnapshot, art: UIImage?, _ w: CGFloat, _ h: CGFloat) {
        let k = unit(w, h), s = Skin.of(d), p = Pen(ctx, s, unit: k, w, h)
        guard d.present else { notSynced(p); return }
        let W = p.W, g = AgendaRows(d, W, p.H, unit: k, square: false)
        p.backdrop(92, 40)
        // 抬头：2/5 + 任务条，右边挂宣告卡的倒计时
        if d.todosTotal > 0 {
            let hx = p.left("\(d.todosDone)/\(d.todosTotal)", 14, 36.5, p.num(33, s.hero)) + 11
            var e = p.left(d.agendaKnown && d.agendaLeft == 0 ? "今天的都做完了" : "今日任务", hx, 21, p.label(12.5, s.onBg))
            // 纸上放不下全部：说一声还剩几件（以前单占一行，那一行现在留给能勾的）
            if d.agendaKnown, d.agendaLeft > g.open { e = p.left("还剩 \(d.agendaLeft) 件", e + 8, 21, p.note(11.5, s.onBgSoft)) }
            if d.hasCard { countdownTail(p, d, d.cardDaysLeft.map(leftText) ?? "\(d.cardPercent)%", 21, 11, e) }
            p.bar(hx, 28, W - 15 - hx, 8.5, pct(d), onBg: true)
        } else {
            // 没有安排：这句话写在纸上，抬头给日期
            let ymd = d.ymd
            var e = p.left("\(ymd.m) 月 \(ymd.d) 日", 15, 31, p.label(17, s.onBg))
            e = p.left(weekday(ymd), e + 8, 31, p.label(13, s.onBgSoft))
            if d.hasCard, let n = d.cardDaysLeft { countdownTail(p, d, leftText(n), 30.5, 11.5, e) }
        }
        p.sheet(g.l, g.t, g.r, g.b)
        list(p, d, g, 13.5)
    }

    /// 抬头右边：宣告卡的名字 + 剩几天。名字放不下就只留天数，天数也放不下就都不写
    private static func countdownTail(_ p: Pen, _ d: VelvetSnapshot, _ tail: String, _ base: CGFloat, _ size: CGFloat, _ from: CGFloat) {
        let q = p.label(size, p.s.onBg), u = p.user(size, p.s.onBgSoft)
        guard p.W - 15 - p.width(tail, q) > from + 14 else { return }
        let x = p.right(tail, p.W - 15, base, q), t = p.fit(d.cardTitle, u, x - from - 20)
        if t.count > 1 { p.right(t, x - 6, base, u) }
    }

    /// 小号：分数、任务条，纸上三行
    static func agendaSquare(_ ctx: inout GraphicsContext, _ d: VelvetSnapshot, art: UIImage?, _ w: CGFloat, _ h: CGFloat) {
        let k = unit(w, h, square: true), s = Skin.of(d), p = Pen(ctx, s, unit: k, w, h)
        guard d.present else { notSynced(p); return }
        let W = p.W, g = AgendaRows(d, W, p.H, unit: k, square: true)
        p.backdrop(84, 40)
        if d.todosTotal > 0 {
            let e = p.left("\(d.todosDone)/\(d.todosTotal)", 13, 37, p.num(32, s.hero)), n = p.label(12, s.onBg)
            let t = d.agendaKnown && d.agendaLeft > g.open ? "还剩 \(d.agendaLeft) 件" : d.agendaKnown && d.agendaLeft == 0 ? "都做完了" : "今日任务"
            if e + 8 + p.width(t, n) < W - 12 { p.right(t, W - 13, 35, n) }
            p.bar(13, 44, W - 26, 7.5, pct(d), onBg: true)
        } else {
            let ymd = d.ymd
            let e = p.left("\(ymd.m) 月 \(ymd.d) 日", 14, 32, p.label(16, s.onBg))
            p.left(weekday(ymd), e + 7, 32, p.label(12, s.onBgSoft))
        }
        p.sheet(g.l, g.t, g.r, g.b)
        list(p, d, g, 12.5)
    }

    private static func empty(_ p: Pen, _ d: VelvetSnapshot, _ x0: CGFloat, _ t: CGFloat, _ x1: CGFloat, _ b: CGFloat) {
        // 快照里最多带十二条：全在桌面上勾完了、后面还有的，请人进 App
        let s = p.s, cy = (t + b) / 2, more = d.agendaKnown && d.agendaLeft > 0, done = d.agendaKnown && d.todosTotal > 0 && !more
        let a = p.label(14, s.ink), n = p.note(11.5, s.soft)
        let big = more ? "还有 \(d.agendaLeft) 件" : done ? "今天的都做完了" : d.nothing
        let sub = more ? "打开 App 接着做" : !d.agendaKnown ? "任务就会出现在这里" : done ? "歇一会儿吧" : "去添一件今天要做的事"
        let mark = done && x1 - x0 > 150
        if mark { p.bullet(x0 + 6, cy - 6, 7, true) }
        let x = mark ? x0 + 20 : x0
        p.left(p.fit(big, a, x1 - x), x, cy - 1, a)
        p.left(p.fit(sub, n, x1 - x), x, cy + 16, n)
    }

    /// 纸上的一列：BIG DEAL 一条、能勾的任务若干行；还有空行就接着列今天做完的
    private static func list(_ p: Pen, _ d: VelvetSnapshot, _ g: AgendaRows, _ small: CGFloat) {
        let s = p.s, size = small + (g.pitch >= 34 ? 0.8 : 0)
        guard d.agendaKnown, d.agendaDeal != nil || !d.agendaItems.isEmpty || g.old > 0 else { empty(p, d, g.x0 + 2, g.t, g.x1, g.b); return }
        if let deal = d.agendaDeal { dealRow(p, deal, g.x0 - 3, g.dealT, g.x1 + 4, g.dealB) }
        for (i, t) in d.agendaDone.prefix(g.old).enumerated() {
            // 做完的：淡一档，只留个勾。点它和点标题一样，打开 App
            let n = g.shown + i, x = g.x0 + g.lean(n), y = g.mid(n), u = p.user(size, s.mono ? Ink.white.alpha(0.6) : s.soft.mix(s.sheet, 0.12))
            p.ticked(x + 8.5, y)
            p.left(p.fit(t, u, g.x1 - g.x0 - 25), x + 25, y + size * 0.35, u)
        }
        for i in 0..<g.shown { itemRow(p, d.agendaItems[i], g.x0 + g.lean(i), g.x1 + g.lean(i), g.mid(i), size) }
        if d.agendaItems.isEmpty, g.old == 0 {
            p.left(d.todosTotal > 0 ? "其余都做完了" : "今天没有别的安排", g.x0 + 3, g.mid(0) + 4.2, p.note(12.5, s.soft))
        }
    }

    /// 一条任务：勾选框、标题、右边是计次和截止。刚勾完的划掉，右边换成「撤回」
    private static func itemRow(_ p: Pen, _ it: VelvetAgendaItem, _ x0: CGFloat, _ x1: CGFloat, _ cy: CGFloat, _ size: CGFloat) {
        let s = p.s, base = cy + size * 0.35, narrow = x1 - x0 < 170, can = !it.id.isEmpty
        var e = x1, x = x0 + 25
        if can { p.tick(x0 + 8.5, cy, done: it.ticked, count: it.target > 1, CGFloat(it.count) / CGFloat(it.target)) } else {
            p.bullet(x0 + 6, cy, 5, it.important)
            x = x0 + 17
        }
        if it.fresh {
            let w = p.chipWidth("撤回", 11)
            p.chip("撤回", e - w + 2, cy, 11, s.track, s.ink, 6)
            e -= w + 5
        } else if let n = it.daysLeft, !narrow || n <= 0 {
            // 窄的地方截止只在来不及的时候说，标题要紧
            let dl = narrow ? (n < 0 ? "逾期" : "今天") : VelvetSnapshot.deadlineTag(n) ?? ""
            e = p.right(dl, e, base, p.label(size - 2, n <= 0 ? s.urgent : s.soft)) - 7
        } else if it.daysLeft == nil, !it.with.isEmpty, !narrow {
            e = p.right(it.with, e, base, p.user(size - 2.2, it.nudged ? s.urgent : s.soft)) - 7
        }
        if it.target > 1 { e = p.right("\(it.count)/\(it.target)", e, base, p.num(size - 0.5, it.bumped ? s.accentInk : s.soft)) - 7 }
        if it.important, !it.ticked, can {
            p.bullet(x + 3.6, cy, 3.9, true)
            x += 11
        }
        let u = p.user(size, it.ticked ? s.soft : s.ink), to = p.left(p.fit(it.title, u, e - x), x, base, u)
        if it.ticked {
            var v = Path()
            v.move(to: CGPoint(x: x - 0.6, y: cy + 0.6))
            v.addLine(to: CGPoint(x: to + 1.4, y: cy + 0.6))
            p.line(v, s.soft, 1.5)
        }
    }

    /// BIG DEAL：纸上最重的一条。底下一根细线 = 立项到截止走了多少
    private static func dealRow(_ p: Pen, _ deal: VelvetAgendaDeal, _ l: CGFloat, _ t: CGFloat, _ r: CGFloat, _ b: CGFloat) {
        let s = p.s, day = s.kind == .p4 && !s.dark && !s.mono
        let plate = s.mono ? Ink.white.alpha(0.30) : day || s.kind == .p5 ? s.ink : s.accent
        let on = day ? Ink(0xfff6d0) : s.onAccent
        let shape: Path
        switch s.kind {
        case .p3: shape = Pen.slab(l, t, r, b, 7)
        case .p5: shape = Pen.rough(l, t, r, b, 3.2, 11)
        case .p4: shape = Pen.round(l, t, r, b, 10)
        case .plain: shape = Pen.round(l, t, r, b, 8)
        }
        p.fill(shape, plate)
        if let used = deal.timeUsed {
            // 线收在板子里面：贴着底边画的话，浅色那截会和纸连成一片，板子像缺了一块
            let q = CGFloat(max(0, min(100, used))) / 100, a = l + 12, z = r - 12, y = b - 3.9
            func rail(_ to: CGFloat, _ i: Ink) {
                var v = Path()
                v.move(to: CGPoint(x: a, y: y))
                v.addLine(to: CGPoint(x: to, y: y))
                p.line(v, i, 1.9)
            }
            rail(z, on.alpha(0.24))
            if q > 0 { rail(a + (z - a) * q, day || s.kind == .p5 ? s.accent : on) }
        }
        let cy = (t + b) / 2 - (deal.timeUsed != nil ? 2.6 : 0), base = cy + 4.6, narrow = r - l < 180
        var e = r - 11
        if let n = deal.daysLeft {
            let lb = narrow ? (n > 0 ? "\(n) 天" : n == 0 ? "今天" : "逾期") : n > 0 ? "剩 \(n) 天" : n == 0 ? "今天截止" : "已过截止"
            if n <= 2 {
                let cp = s.kind == .p5 ? s.accent : day ? Ink(0xffd900) : s.dark ? s.bg : .white
                let ct = s.kind == .p5 ? s.onAccent : day ? s.ink : s.urgent
                let w = p.chipWidth(lb, 11)
                p.chip(lb, e - w + 3, cy, 11, cp, ct, 7)
                e -= w + 5
            } else { e = p.right(lb, e, base - 0.4, p.label(11.5, on)) - 9 }
        }
        if deal.total > 0, !narrow { e = p.right("\(deal.done)/\(deal.total)", e, base, p.num(12.5, s.mono ? on.alpha(0.8) : plate.mix(on, 0.78))) - 9 }
        let u = p.user(13, on)
        p.left(p.fit(deal.title, u, e - l - 12), l + 12, base, u)
    }

    // ── 牌与月 ──────────────────────────────────────────────────────

    /// 牌面满铺，下面一条写牌名和月相
    static func tarot(_ ctx: inout GraphicsContext, _ d: VelvetSnapshot, art: UIImage?, _ w: CGFloat, _ h: CGFloat) {
        let s = Skin.of(d), p = Pen(ctx, s, unit: unit(w, h, square: true), w, h)
        guard d.present else { notSynced(p); return }
        let W = p.W, H = p.H, bh: CGFloat = 47, y = H - bh
        if d.drawn, let art = art, !s.mono {
            p.picture(art, 0, 0, W, H, vy: 0.16, zoom: d.tarotSet == "p3" ? 1 : 1.09, upside: d.tarotReversed)
        } else {
            p.backdrop(W * 0.7, H * 0.34)
            let r = min(W, H - bh) * 0.24, cy = (H - bh) / 2 + 4
            if s.mono, d.drawn, !d.tarotRoman.isEmpty {
                // 色调模式不铺图（不透明的图会变成一整块白）：罗马数字写大
                var f = p.num(46, s.hero)
                while f.size > 20, p.width(d.tarotRoman, f) > W - 30 { f.size -= 2 }
                p.mid(d.tarotRoman, W / 2, cy + f.size * 0.36, f)
            } else {
                p.fill(s.kind == .p5 ? Pen.penta(W / 2, cy, r) : Pen.spark(W / 2, cy, r * 1.15), s.kind == .p5 ? s.onBg : s.hero)
            }
        }
        // 底下那条
        let band: Path
        var plate: Ink, on = s.ink, soft = s.soft
        switch s.kind {
        case .p4: band = Pen.round(-1, y, W + 1, H + 24, 17); plate = s.sheet
        case .p5:
            if !s.mono { p.fill(Pen.rough(-6, y - 5, W + 6, H + 20, 7, 33), s.onAccent) }
            band = Pen.rough(-6, y - 1, W + 6, H + 20, 6, 35)
            plate = .black; on = s.onAccent; soft = s.onBgSoft
        case .plain: band = Pen.round(-1, y, W + 1, H + 24, 15); plate = s.dark ? s.sheet : .white
        case .p3:
            band = Pen.poly([CGPoint(x: 0, y: y + 9), CGPoint(x: W, y: y - 3), CGPoint(x: W, y: H), CGPoint(x: 0, y: H)])
            plate = s.dark ? s.bg : s.ink; on = .white; soft = plate.mix(.white, 0.68)
        }
        if s.mono { plate = Ink.white.alpha(0.16); on = .white; soft = Ink.white.alpha(0.7) }
        p.fill(band, plate)
        let x: CGFloat = 14, y1 = H - 24, y2 = H - 9.5
        var np = d.drawn ? p.user(17, on) : p.label(16, on)
        np.slant = s.kind == .p3
        let rp = p.label(11.5, soft), tail = d.drawn && d.tarotReversed ? p.width("逆位", rp) + 7 : 0
        let ne = p.left(p.fit(d.drawn ? d.tarotName : "今天还没抽", np, W - x * 2 - tail), x, y1, np)
        if tail > 0 { p.left("逆位", ne + 7, y1, rp) }
        if !d.moonName.isEmpty {
            p.moon(d.moonPhase, x + 5, y2 - 3.9, 5)
            p.left(p.fit("\(d.moonName) · \(Int((d.moonIllum * 100).rounded()))%", rp, W - x * 2 - 14), x + 14, y2, rp)
        }
        p.fortune(d, W - 9, 19, 12.5)
    }
}

/// 清单纸上每一行摆在哪（第 38 批 jj，对位安卓的 VelvetFaces.Rows）。画的时候用、铺点击区的时候也用（VelvetTickButtons），永远对得上。
/// 行高先保证手指点得准（中号大号 27pt、小号 25pt 起），剩下的地方再匀给各行。
struct AgendaRows {
    /// 勾选框那一列从 x0 往右占多宽、「撤回」那一列从 x1 往左占多宽
    static let tickW: CGFloat = 26, undoW: CGFloat = 46
    /// 纸的四边；任务从 top 起，每行 pitch 高
    let l: CGFloat, t: CGFloat, r: CGFloat, b: CGFloat, x0: CGFloat, x1: CGFloat, top: CGFloat, pitch: CGFloat
    /// BIG DEAL 那条
    let dealT: CGFloat, dealB: CGFloat
    /// 露出来几条、里面还没做完的几条（刚勾完、停在原地的不算）、下面还能排几条做完的
    let shown: Int, open: Int, old: Int
    private let slanted: Bool

    init(_ d: VelvetSnapshot, _ W: CGFloat, _ H: CGFloat, unit: CGFloat, square: Bool) {
        let head: CGFloat = square ? (d.todosTotal > 0 ? 58 : 46) : 46, pad: CGFloat = square ? 4 : 5
        l = square ? 8 : 10; t = head; r = W - l; b = H - l
        x0 = l + (square ? 9 : 12); x1 = r - (square ? 10 : 13)
        dealT = t + pad; dealB = dealT + 28
        let y = d.agendaDeal != nil ? dealB + 2 : dealT, end = b - pad, least = (square ? 25 : 27) / unit
        let slots = max(1, Int(((end - y) / least + 0.02).rounded(.down)))
        shown = d.agendaKnown ? min(d.agendaItems.count, slots) : 0
        open = d.agendaItems.prefix(shown).filter { !$0.ticked }.count
        old = min(d.agendaDone.count, slots - shown)
        let lines = CGFloat(max(1, shown + old))
        pitch = min((end - y) / lines, max(least, square ? 32 : 37))
        // 行少的时候别全挤在上面
        top = y + min((end - y - pitch * lines) * 0.42, 9)
        slanted = Skin.kind(d) == .p3
    }

    func mid(_ i: Int) -> CGFloat { top + pitch * (CGFloat(i) + 0.5) }

    /// 蓝粉的纸是斜的：每一行跟着纸边往里挪一点，左右留的空才一样宽
    func lean(_ i: Int) -> CGFloat { slanted ? 9 * ((b - mid(i)) / (b - t) - 0.5) : 0 }
}

// ── 月历 ────────────────────────────────────────────────────────────
// 左边一栏：几号、周几、这个月记了几天、最近的一个截止；右边整月的格子——记得越多颜色越深，
// 有截止的那天右上角一枚记号（每套皮肤自己的符号），今天那格整块反色。只有数字，不带任何任务标题。
// 大号换成「顶上一条、下面整幅日历」。

/// 月历的版面，单位都是格。画的时候用、铺点击区的时候也用（VelvetDayLinks），所以两边永远对得上。
struct MonthLayout {
    static let week = ["日", "一", "二", "三", "四", "五", "六"]

    let year: Int, month: Int, today: Int
    /// 1 号是周几（0 = 周日）、这个月几天、排几行
    let first: Int, days: Int, rows: Int
    let stack: Bool
    let colW: CGFloat
    /// 纸的四边（自定义没有纸，只当边界用）
    let l: CGFloat, t: CGFloat, r: CGFloat, b: CGFloat
    /// 格子区左上角、一格多大、周几那行的基线
    let gx: CGFloat, gy: CGFloat, cw: CGFloat, ch: CGFloat, head: CGFloat

    init(_ kind: Skin.Kind, _ W: CGFloat, _ H: CGFloat, _ ymd: (y: Int, m: Int, d: Int)) {
        year = ymd.y; month = ymd.m; today = ymd.d
        first = MonthLayout.weekday(ymd.y, ymd.m, 1)
        days = MonthLayout.length(ymd.y, ymd.m)
        rows = (first + days + 6) / 7
        stack = H > W * 0.62
        let paper = kind != .plain, pad: CGFloat = paper ? 7 : 0, foot: CGFloat = paper ? 5 : 0
        t = stack ? 80 : 10
        r = W - 11
        b = H - 10
        head = t + (stack ? 15 : 13)
        gy = head + 5
        ch = (b - foot - gy) / CGFloat(rows)
        // 格子最扁到 2.1 : 1；再宽的地方让给左边
        colW = stack ? W : max(104, r - 6 - (ch * 2.1 * 7 + pad * 2))
        l = stack ? 12 : colW + 6
        gx = l + pad
        cw = (r - pad - gx) / 7
    }

    /// 第 d 天的格子（带间隙前）
    func cell(_ d: Int) -> CGRect {
        CGRect(x: gx + CGFloat((first + d - 1) % 7) * cw, y: gy + CGFloat((first + d - 1) / 7) * ch, width: cw, height: ch)
    }

    /// 公历的周几（0 = 周日）和天数：自己算，不跟系统日历走——有人把系统设成佛历或和历，年份会差几百年
    static func weekday(_ y: Int, _ m: Int, _ d: Int) -> Int {
        let t = [0, 3, 2, 5, 0, 3, 5, 1, 4, 6, 2, 4], yy = m < 3 ? y - 1 : y
        return (yy + yy / 4 - yy / 100 + yy / 400 + t[max(0, min(11, m - 1))] + d) % 7
    }

    static func length(_ y: Int, _ m: Int) -> Int {
        if m == 2 { return (y % 4 == 0 && y % 100 != 0) || y % 400 == 0 ? 29 : 28 }
        return [4, 6, 9, 11].contains(m) ? 30 : 31
    }
}

extension Face {
    private static func at(_ v: [Int], _ day: Int) -> Int { day >= 1 && day <= v.count ? v[day - 1] : 0 }

    static func calendar(_ ctx: inout GraphicsContext, _ d: VelvetSnapshot, art: UIImage?, _ w: CGFloat, _ h: CGFloat) {
        let s = Skin.of(d), p = Pen(ctx, s, unit: unit(w, h), w, h)
        guard d.present else { notSynced(p); return }
        let W = p.W, H = p.H, ymd = d.ymd, g = MonthLayout(s.kind, W, H, ymd), marks = d.monthMarks

        var recDays = 0, next: Int?, late = 0
        for i in 1...g.days where marks {
            if i <= g.today, at(d.monthRec, i) > 0 { recDays += 1 }
            if at(d.monthDue, i) > 0 { if i < g.today { late += 1 } else if next == nil { next = i } }
        }
        let day = String(g.today), wk = weekday(ymd), mon = "\(g.month) 月"
        let rec = !marks ? "打开一次 App" : recDays == 0 ? "还没有记录" : "记了 \(recDays) 天"
        let due: String
        if !marks { due = "这里就会更新" } else if let n = next {
            due = n == g.today ? "今天截止" : n == g.today + 1 ? "明天截止" : "\(n - g.today) 天后截止"
        } else { due = late > 0 ? "\(late) 天有逾期" : "本月没有截止" }
        let mark = marks && (next != nil || late > 0)

        let q = p.label(13, s.onBg), qs = p.label(13, s.onBgSoft)
        if g.stack {
            // 顶上一条
            p.backdrop(W * 0.52, 84, ghost: d.monthEn, min(118, W * 0.36), 60, min(54, W * 0.155))
            let nx = p.big(day, 15, 56, 50, s.hero) + 10, x = W - 16
            p.left(mon, nx, 34, q)
            p.left(wk, nx, 54, qs)
            p.right(rec, x, 34, q)
            let e = p.right(due, x, 54, q)
            if mark { p.dueMark(e - 9, 54 - 13 * 0.37, 5.2, onBg: true) }
        } else {
            let ghost = d.monthEn.isEmpty || s.kind != .p3 ? 0 : min(74, 60 * (g.colW - 12) / p.width(d.monthEn, p.label(60, s.accent)))
            p.backdrop(g.colW, H * 0.34, ghost: d.monthEn, 10, H - 11, ghost)
            let e = p.left(mon, 15, 27, q)
            p.left(wk, e + 6, 27, qs)
            p.big(day, 14, 82, 57, s.hero)
            p.left(rec, 15, 113, q)
            if mark { p.dueMark(19, 135 - 13 * 0.37, 5.2, onBg: true) }
            p.left(due, mark ? 29 : 15, 135, q)
        }
        grid(p, d, g, marks)
    }

    private static func grid(_ p: Pen, _ d: VelvetSnapshot, _ g: MonthLayout, _ marks: Bool) {
        let s = p.s, paper = s.kind != .plain
        if paper { p.sheet(g.l, g.t, g.r, g.b) }
        for i in 0..<7 {
            let i6 = i == 0 || i == 6 ? (s.kind == .p4 ? s.ink : s.accentInk) : s.soft
            p.mid(MonthLayout.week[i], g.gx + g.cw * (CGFloat(i) + 0.5), g.head, p.label(10.5, i6))
        }
        let gap: CGFloat = 1.6, size = min(min(g.ch * 0.56, g.cw * 0.5), 15.5)
        // 今天那格画在最后：它比别的格子大一圈，会压到邻居
        for i in Array(1...g.days).filter({ $0 != g.today }) + [g.today] {
            var c = g.cell(i).insetBy(dx: gap, dy: gap)
            if s.kind == .p4, g.cw > g.ch * 1.5 {
                let m = (c.width - c.height * 1.42) / 2
                if m > 0 { c = c.insetBy(dx: m, dy: 0) }
            }
            let n = marks ? at(d.monthRec, i) : 0, today = i == g.today
            let ink: Ink
            if today {
                p.fill(p.plate(c.minX - 1.5, c.minY - 1.5, c.maxX + 1.5, c.maxY + 1.5, i), s.today)
                ink = s.onToday ?? s.bg
            } else if i < g.today, n > 0 {
                // 色调模式里格子和数字都是白的：底板压暗，数字才浮得出来
                let plate = s.mono ? Ink.white.alpha([0.14, 0.22, 0.30, 0.38][n >= 6 ? 3 : n >= 4 ? 2 : n >= 2 ? 1 : 0]) : s.shade(n)
                p.fill(p.plate(c.minX, c.minY, c.maxX, c.maxY, i), plate)
                ink = s.on(plate)
            } else if i > g.today {
                ink = s.ink
            } else {
                ink = s.mono ? Ink.white.alpha(0.55) : (paper ? s.sheet : s.bg).mix(s.soft, 0.68)
            }
            let fs = today ? size * 1.12 : size
            let write = { p.mid(String(i), c.midX, c.midY + fs * 0.36, p.num(fs, ink)) }
            if s.mono, today { p.cut(write) } else { write() }
            if marks, at(d.monthDue, i) > 0 { dueCorner(p, c, today) }
        }
    }

    /// 有截止的那天：右上角一枚看得见的记号
    private static func dueCorner(_ p: Pen, _ c: CGRect, _ today: Bool) {
        let s = p.s, k = min(c.width, c.height), r = c.maxX, t = c.minY
        // 记号外面描一圈纸色，和格子分开；色调模式没有「纸色」，改成从画面里挖掉一圈
        func ring(_ q: Path, _ w: CGFloat, _ join: CGLineJoin) {
            if s.mono { p.cut { p.line(q, .white, w, join: join) } } else { p.line(q, s.kind == .plain ? s.bg : s.sheet, w, join: join) }
        }
        switch s.kind {
        case .p3:
            let z = k * 0.42, cut = min(c.width * 0.13, k * 0.24)
            let q = Pen.poly([CGPoint(x: r - z * 1.25, y: t), CGPoint(x: r, y: t), CGPoint(x: r - cut * z / c.height, y: t + z)])
            if s.mono, today { p.cut { p.fill(q, .white) } } else { p.fill(q, s.due) }
        case .p4:
            let q = Pen.star(r - k * 0.12, t + k * 0.16, k * 0.31, 4, 0.38, 0)
            ring(q, k * 0.12, .round)
            p.fill(q, s.due)
        case .p5:
            let q = Pen.star(r + k * 0.02, t + k * 0.08, k * 0.31, 5, 0.44, 0.2)
            ring(q, k * 0.15, .miter)
            p.fill(q, today ? s.accent : s.due)
        case .plain:
            let z = k * 0.15, q = Pen.circle(r - z * 0.7, t + z * 0.7, z)
            ring(q, z * 1.1, .round)
            p.fill(q, s.due)
        }
    }
}

// ── 锁屏 accessoryRectangular ───────────────────────────────────────
// 锁屏组件被系统按 vibrancy 渲染：彩色会被抹平成单色调，只有**明暗层次**能活下来。
// 所以这几块全部用白色 + 不透明度分层画，让系统自己去染；皮肤只换形状（第 38 批 hh）：
// 蓝粉斜切板和斜体字、黄的药丸和衬线数字、红的毛边、自定义的圆角。
// 空间只有 ~155×65pt：幽灵字、角标、月相名一律不上。
// 第 5 轮重排（模拟器实测：连续天数两位数起「征途」右栏整个画不出；「今日」的
// 「今日没有安排」超出右缘）：左块按可用宽度收缩，右栏永远有最小地皮。
extension Face {

    /// 快照缺失时的单行引导（锁屏版 notSynced）
    private static func lockNotSynced(_ ctx: inout GraphicsContext, _ w: CGFloat, _ h: CGFloat) {
        let k = Skin.Kind.p3   // 从没打开过：默认就是蓝
        Draw.text(&ctx, "打开一次靛蓝色房间", size: h * 0.24, color: .white, bold: true, slant: k == .p3,
                  x: w / 2, baselineY: h * 0.58, align: .center)
    }

    /// 锁屏「今日」：日期大字 | 任务分数 + 迷你进度 | 热力条（安卓 dailyCompact 的信息序）
    static func lockDaily(_ ctx: inout GraphicsContext, _ s: VelvetSnapshot, art: UIImage?,
                          _ w: CGFloat, _ h: CGFloat) {
        guard s.present else { lockNotSynced(&ctx, w, h); return }
        let k = Skin.kind(s)
        let pad = h * 0.10
        let rx = w - pad

        // 左：日期大字（28 + SEP/SUN 两行小签）——右栏至少留 42% 的宽度
        var daySize = h * 0.56
        var dayW = Draw.measure(ctx, s.day, size: daySize, serif: k == .p4)
        if pad + dayW + h * 0.75 > w * 0.5 {
            daySize = h * 0.46
            dayW = Draw.measure(ctx, s.day, size: daySize, serif: k == .p4)
        }
        Draw.text(&ctx, s.day, size: daySize, color: .white, bold: true, slant: k == .p3, serif: k == .p4,
                  x: pad, baselineY: h * 0.5 + daySize * 0.35)
        // 月份顶着数字的上沿，周几和数字同一条基线
        Draw.text(&ctx, s.monthEn, size: h * 0.15, color: .white.opacity(0.75), bold: true, slant: false,
                  x: pad + dayW + h * 0.12, baselineY: h * 0.5 - daySize * 0.35 + h * 0.108)
        Draw.text(&ctx, s.weekdayEn, size: h * 0.15, color: .white.opacity(0.6), bold: true, slant: false,
                  x: pad + dayW + h * 0.12, baselineY: h * 0.5 + daySize * 0.35)

        // 右上：今日任务分数 + 迷你进度条（放不下条就只放分数；没安排时一句话按宽度截）
        let px = min(pad + dayW + h * 0.75, w * 0.56)
        if s.todosTotal > 0 {
            let frac = "\(s.todosDone)/\(s.todosTotal)"
            let fw = Draw.measure(ctx, frac, size: h * 0.26, serif: k == .p4)
            Draw.text(&ctx, frac, size: h * 0.26, color: .white, bold: true, slant: k == .p3, serif: k == .p4,
                      x: px, baselineY: h * 0.40)
            let barX = px + fw + h * 0.14
            if rx - barX > h * 0.4 {
                lockBar(&ctx, k, x: barX, y: h * 0.22, w: rx - barX, h: h * 0.16,
                        ratio: Double(s.todosDone) / Double(s.todosTotal))
            }
        } else {
            let t = Draw.fit(ctx, "今日没有安排", size: h * 0.2, maxW: rx - px)
            Draw.text(&ctx, t.isEmpty ? "无安排" : t, size: h * 0.2, color: .white.opacity(0.75), bold: true, slant: false,
                      x: px, baselineY: h * 0.40)
        }

        // 右下：热力条（最近 14 天，锁屏放 28 格会糊成噪点）
        let keep = min(14, s.heat.count)
        let tail = keep > 0 ? Array(s.heat.suffix(keep)) : [0]
        lockHeat(&ctx, k, tail, x: px, y: h * 0.58, w: rx - px, h: h * 0.24)
    }

    /// 锁屏「征途」：连续徽章 + 月相 | 宣告卡 / 今日任务。
    /// 徽章按可用宽度收缩（先「天连续」，放不下就只写「天」），右栏至少留 40% 宽——
    /// 以前徽章一宽（两位数起）右栏就被整个跳过，用户看到的是「只有一个连续天数」。
    static func lockJourney(_ ctx: inout GraphicsContext, _ s: VelvetSnapshot, art: UIImage?,
                            _ w: CGFloat, _ h: CGFloat) {
        guard s.present else { lockNotSynced(&ctx, w, h); return }
        let k = Skin.kind(s)
        let pad = h * 0.10
        let rx = w - pad
        let plateMaxW = w * 0.46

        let st = s.streakText
        var numSize = h * 0.42
        var unit = s.streakPending ? "" : "天连续"
        var stW = Draw.measure(ctx, st, size: numSize, serif: k == .p4)
        var unitW = unit.isEmpty ? 0 : Draw.measure(ctx, unit, size: h * 0.17)
        var plateW = stW + unitW + h * 0.4
        if plateW > plateMaxW && !unit.isEmpty {
            unit = "天"
            unitW = Draw.measure(ctx, unit, size: h * 0.17)
            plateW = stW + unitW + h * 0.4
        }
        if plateW > plateMaxW {
            numSize = h * 0.34
            stW = Draw.measure(ctx, st, size: numSize, serif: k == .p4)
            plateW = stW + unitW + h * 0.36
        }
        ctx.fill(Draw.plate(k, pad, h * 0.16, pad + plateW, h * 0.62, cut: h * 0.14), with: .color(.white.opacity(0.92)))
        Draw.text(&ctx, st, size: numSize, color: .black, bold: true, slant: k == .p3, serif: k == .p4,
                  x: pad + h * 0.14, baselineY: h * 0.39 + numSize * 0.36)
        if !unit.isEmpty {
            Draw.text(&ctx, unit, size: h * 0.17, color: .black.opacity(0.8), bold: true, slant: false,
                      x: pad + h * 0.17 + stW, baselineY: h * 0.39 + numSize * 0.34)
        }

        // 左下：月相 + 亮度读数（待续时改写一句提示）
        let mr = h * 0.11
        Draw.moonMono(&ctx, phase: s.moonPhase, cx: pad + mr, cy: h * 0.82, r: mr)
        let moonTxt = s.streakPending ? "今天待续" : "\(Int((s.moonIllum * 100).rounded()))%"
        Draw.text(&ctx, Draw.fit(ctx, moonTxt, size: h * 0.16, maxW: plateW - mr * 2 - h * 0.1),
                  size: h * 0.16, color: .white.opacity(0.7), bold: true, slant: false,
                  x: pad + mr * 2 + h * 0.1, baselineY: h * 0.875)

        // 右：宣告卡（无卡 → 今日任务补位）——右栏永远有地皮
        let px = pad + plateW + h * 0.3
        let colR = rx - px
        if let title = s.cardTitle, !title.isEmpty {
            let t = Draw.fit(ctx, title, size: h * 0.19, maxW: colR)
            Draw.text(&ctx, t, size: h * 0.19, color: .white.opacity(0.85), bold: true, slant: false,
                      x: px, baselineY: h * 0.36)
            // 纯倒计时的卡读「剩 N 天」，其余读百分比
            let big: String
            if s.cardMode == "deadline", let d = s.cardDaysLeft {
                big = d < 0 ? "已过期" : d == 0 ? "今天" : "\(d)天"
            } else {
                big = "\(s.cardPercent)%"
            }
            let pw = Draw.measure(ctx, big, size: h * 0.26, serif: k == .p4)
            Draw.text(&ctx, big, size: h * 0.26, color: .white, bold: true, slant: k == .p3, serif: k == .p4,
                      x: px, baselineY: h * 0.72)
            let barX = px + pw + h * 0.14
            if rx - barX > h * 0.4 {
                lockBar(&ctx, k, x: barX, y: h * 0.56, w: rx - barX, h: h * 0.16,
                        ratio: Double(s.cardPercent) / 100)
            }
        } else if s.todosTotal > 0 {
            Draw.text(&ctx, "今日任务", size: h * 0.17, color: .white.opacity(0.7), bold: true, slant: false,
                      x: px, baselineY: h * 0.36)
            let frac = "\(s.todosDone)/\(s.todosTotal)"
            let fw = Draw.measure(ctx, frac, size: h * 0.26, serif: k == .p4)
            Draw.text(&ctx, frac, size: h * 0.26, color: .white, bold: true, slant: k == .p3, serif: k == .p4,
                      x: px, baselineY: h * 0.72)
            let barX = px + fw + h * 0.14
            if rx - barX > h * 0.4 {
                lockBar(&ctx, k, x: barX, y: h * 0.56, w: rx - barX, h: h * 0.16,
                        ratio: Double(s.todosDone) / Double(s.todosTotal))
            }
        } else if let st = s.status {
            // 没卡也没任务：把名片状态放这
            let t = Draw.fit(ctx, "\(st.emoji) \(st.label)", size: h * 0.19, maxW: colR)
            Draw.text(&ctx, t, size: h * 0.19, color: .white.opacity(0.85), bold: true, slant: false,
                      x: px, baselineY: h * 0.5)
        }
    }

    /// 锁屏「清单」：三行满铺——BIG DEAL 整宽白板 → 任务整宽行 → 底行分数+整体条+还有几项。
    /// v2 重排（用户实机反馈「完全没有显示全」）：原版左侧的大分数锚点吃掉 1/3 宽度，
    /// 标题只剩七八个字的地皮；这块组件的主角是**文字**，分数降格进底行，标题地皮翻倍。
    /// 单色下的高亮层级：白板反转 > 满白实心 tick（重要）> 0.75 白（普通）。
    /// 第 5 轮：第一行带截止日标签；BIG DEAL 剩 ≤3 天加「!」；一起进步在底行画 ⇄ 加状态。
    static func lockAgenda(_ ctx: inout GraphicsContext, _ s: VelvetSnapshot, art: UIImage?,
                           _ w: CGFloat, _ h: CGFloat) {
        guard s.present else { lockNotSynced(&ctx, w, h); return }
        let k = Skin.kind(s)
        let pad = h * 0.08
        let rx = w - pad
        let items = s.openItems

        if !s.agendaKnown {
            Draw.text(&ctx, "打开 App 同步", size: h * 0.20, color: .white.opacity(0.85), bold: true, slant: k == .p3,
                      x: w / 2, baselineY: h * 0.56, align: .center)
            return
        }

        // 空态：一句话居中交代，不摆架子
        if s.agendaDeal == nil && items.isEmpty {
            Draw.text(&ctx, s.todosTotal > 0 ? "今日任务全部完成" : "今日没有安排",
                      size: h * 0.20, color: .white.opacity(0.85), bold: true, slant: k == .p3,
                      x: w / 2, baselineY: h * 0.42, align: .center)
            if s.todosTotal > 0 {
                lockBar(&ctx, k, x: w * 0.22, y: h * 0.58, w: w * 0.56, h: h * 0.13, ratio: 1)
            }
            return
        }

        // 行一（y 0.04h–0.36h）：BIG DEAL 整宽白板，否则第一条任务（带截止日标签）
        var drawnItems = 0
        if let deal = s.agendaDeal {
            ctx.fill(Draw.plate(k, pad, h * 0.04, rx, h * 0.36, cut: h * 0.10), with: .color(.white.opacity(0.92)))
            var reserve: CGFloat = 0
            if let days = deal.daysLeft {
                // 紧迫态（剩 ≤3 天）加「!」
                let label = (days > 0 ? "剩\(days)天" : days == 0 ? "今天截止" : "已过截止") + (days <= 3 ? "!" : "")
                let dw = Draw.measure(ctx, label, size: h * 0.15)
                Draw.text(&ctx, label, size: h * 0.15, color: .black.opacity(0.75), bold: true, slant: false,
                          x: rx - h * 0.14, baselineY: h * 0.28, align: .right)
                reserve = dw + h * 0.22
            }
            let t = Draw.fit(ctx, deal.title, size: h * 0.19,
                             maxW: rx - h * 0.14 - reserve - (pad + h * 0.14))
            Draw.text(&ctx, t, size: h * 0.19, color: .black, bold: true, slant: k == .p3,
                      x: pad + h * 0.14, baselineY: h * 0.28)
        } else {
            lockItemRow(&ctx, k, items[0], px: pad, rx: rx, baselineY: h * 0.26, h: h, tag: true)
            drawnItems = 1
        }

        // 行二（基线 0.58h）：下一条任务，整宽
        if items.count > drawnItems {
            lockItemRow(&ctx, k, items[drawnItems], px: pad, rx: rx, baselineY: h * 0.58, h: h,
                        tag: s.agendaDeal != nil)   // 有 BIG DEAL 时这才是第一条任务，标签给它
            drawnItems += 1
        } else if s.agendaDeal != nil {
            Draw.text(&ctx, s.todosTotal > 0 ? "其余任务已完成" : "今日没有其他安排",
                      size: h * 0.16, color: .white.opacity(0.6), bold: true, slant: false,
                      x: pad + h * 0.26, baselineY: h * 0.58)
        }

        // 行三（基线 0.90h）：分数 + 整体进度条 + 「+N」/ 一起进步
        let frac = s.todosTotal > 0 ? "\(s.todosDone)/\(s.todosTotal)" : "0/0"
        let fw = Draw.measure(ctx, frac, size: h * 0.18, serif: k == .p4)
        Draw.text(&ctx, frac, size: h * 0.18, color: .white, bold: true, slant: k == .p3, serif: k == .p4,
                  x: pad, baselineY: h * 0.90)
        var barRx = rx
        let more = s.agendaLeft - drawnItems
        var tailTxt = ""
        if let p = s.pact, p.state == "nudged" || p.state == "partnerDone" {
            tailTxt = "⇄ " + (p.state == "nudged" ? "催你了" : "Ta 已完成") + (more > 0 ? " +\(more)" : "")
        } else if more > 0 {
            tailTxt = "还有 \(more) 项"
        }
        if !tailTxt.isEmpty {
            let mw = Draw.measure(ctx, tailTxt, size: h * 0.15)
            Draw.text(&ctx, tailTxt, size: h * 0.15, color: .white.opacity(0.6), bold: true, slant: false,
                      x: rx, baselineY: h * 0.895, align: .right)
            barRx = rx - mw - h * 0.16
        }
        let barX = pad + fw + h * 0.14
        if s.todosTotal > 0, barRx - barX > h * 0.4 {
            lockBar(&ctx, k, x: barX, y: h * 0.77, w: barRx - barX, h: h * 0.13,
                    ratio: Double(s.todosDone) / Double(s.todosTotal))
        }
    }

    /// 锁屏任务行：tick + 标题 +（计次任务的）c/n +（tag=true 时）截止日标签。重要任务满白 + 实心感
    private static func lockItemRow(_ ctx: inout GraphicsContext, _ k: Skin.Kind, _ it: VelvetAgendaItem,
                                    px: CGFloat, rx: CGFloat, baselineY: CGFloat, h: CGFloat, tag: Bool = false) {
        Draw.mark(&ctx, k, x: px, y: baselineY - h * 0.13, w: h * 0.17, h: h * 0.12, important: it.important)
        var reserve: CGFloat = 0
        if it.target > 1 {
            let frac = "\(it.count)/\(it.target)"
            Draw.text(&ctx, frac, size: h * 0.15, color: .white.opacity(0.65), bold: true, slant: k == .p3, serif: k == .p4,
                      x: rx, baselineY: baselineY, align: .right)
            reserve = Draw.measure(ctx, frac, size: h * 0.15, serif: k == .p4) + h * 0.4
        }
        if tag, let d = VelvetSnapshot.deadlineTag(it.daysLeft, compact: true) {
            let dw = Draw.measure(ctx, d, size: h * 0.14)
            Draw.text(&ctx, d, size: h * 0.14, color: .white.opacity((it.daysLeft ?? 99) <= 0 ? 1 : 0.65),
                      bold: true, slant: false, x: rx - reserve, baselineY: baselineY, align: .right)
            reserve += dw + h * 0.2
        }
        let t = Draw.fit(ctx, it.title, size: h * 0.19, maxW: rx - reserve - (px + h * 0.26))
        Draw.text(&ctx, t, size: h * 0.19, color: .white.opacity(it.important ? 1 : 0.78),
                  bold: true, slant: false, x: px + h * 0.26, baselineY: baselineY)
    }

    /// 锁屏迷你进度条：白轨（低不透明度）+ 白填充
    private static func lockBar(_ ctx: inout GraphicsContext, _ k: Skin.Kind,
                                x: CGFloat, y: CGFloat, w: CGFloat, h: CGFloat, ratio: Double) {
        let all = Draw.plate(k, x, y, x + w, y + h, cut: h * 0.62, seed: 21)
        ctx.fill(all, with: .color(.white.opacity(0.28)))
        let p = CGFloat(max(0, min(1, ratio)))
        guard p > 0 else { return }
        var part = ctx
        part.clip(to: all)
        part.fill(Draw.plate(k, x, y, x + max(h * 1.2, w * p), y + h, cut: h * 0.62, seed: 21), with: .color(.white))
    }

    /// 锁屏热力条：白色不透明度四档（彩色 shade 在 vibrancy 下没有意义）
    private static func lockHeat(_ ctx: inout GraphicsContext, _ k: Skin.Kind, _ heat: [Int],
                                 x: CGFloat, y: CGFloat, w: CGFloat, h: CGFloat) {
        let n = max(1, heat.count)
        let gap = max(1.0, w / CGFloat(n) * 0.16)
        let cw = (w - gap * CGFloat(n - 1)) / CGFloat(n)
        let cut = min(cw * 0.42, h * 0.28)
        for i in 0..<n {
            let v = i < heat.count ? heat[i] : 0
            let op: Double = v <= 0 ? 0.22 : v >= 5 ? 1 : v >= 3 ? 0.8 : v >= 2 ? 0.6 : 0.42
            let cx = x + CGFloat(i) * (cw + gap)
            ctx.fill(Draw.plate(k, cx, y, cx + cw, y + h, cut: cut, seed: i + 3), with: .color(.white.opacity(op)))
        }
    }
}

// ── 锁屏圆形 / 单行（第 5 轮新规格） ──────────────────────────────────
// 圆形只放一个读数 + 一圈仪表；单行只放一句话（系统只认 Text）。
extension Face {

    /// 圆环仪表：轨道 + 进度弧（12 点起顺时针）
    private static func ring(_ ctx: inout GraphicsContext, cx: CGFloat, cy: CGFloat, r: CGFloat,
                             ratio: Double, width: CGFloat) {
        let track = Path(ellipseIn: CGRect(x: cx - r, y: cy - r, width: r * 2, height: r * 2))
        ctx.stroke(track, with: .color(.white.opacity(0.28)), lineWidth: width)
        let p = max(0, min(1, ratio))
        guard p > 0 else { return }
        var arc = Path()
        arc.addArc(center: CGPoint(x: cx, y: cy), radius: r, startAngle: .degrees(-90),
                   endAngle: .degrees(-90 + 360 * p), clockwise: false)
        ctx.stroke(arc, with: .color(.white), style: StrokeStyle(lineWidth: width, lineCap: .round))
    }

    /// 圆形「清单」：今日任务仪表（只画进度，不放截止日——圆里塞不下字）
    static func circularAgenda(_ ctx: inout GraphicsContext, _ s: VelvetSnapshot, _ w: CGFloat, _ h: CGFloat) {
        let k = Skin.kind(s)
        let cx = w / 2, cy = h / 2, r = min(w, h) / 2 - h * 0.1
        guard s.present else {
            Draw.text(&ctx, "✦", size: h * 0.36, color: .white, bold: true, slant: false, x: cx, baselineY: cy + h * 0.13, align: .center)
            return
        }
        let ratio = s.todosTotal > 0 ? Double(s.todosDone) / Double(s.todosTotal) : 0
        ring(&ctx, cx: cx, cy: cy, r: r, ratio: ratio, width: h * 0.09)
        if s.todosTotal > 0 {
            // 两位数的分数（11/18）会顶到圆环：放不下就缩
            let t = "\(s.todosDone)/\(s.todosTotal)"
            var size = h * 0.26
            while size > h * 0.16, Draw.measure(ctx, t, size: size, serif: k == .p4) > r * 1.5 { size -= h * 0.01 }
            Draw.text(&ctx, t, size: size, color: .white, bold: true, slant: k == .p3, serif: k == .p4,
                      x: cx, baselineY: cy + h * 0.04, align: .center)
            Draw.text(&ctx, "任务", size: h * 0.13, color: .white.opacity(0.7), bold: true, slant: false,
                      x: cx, baselineY: cy + h * 0.21, align: .center)
        } else {
            Draw.text(&ctx, "✦", size: h * 0.3, color: .white, bold: true, slant: false, x: cx, baselineY: cy + h * 0.11, align: .center)
        }
    }

    /// 圆形「征途」：宣告卡倒计时（剩 N 天 + 时间弧）；没有卡就是连续天数
    static func circularJourney(_ ctx: inout GraphicsContext, _ s: VelvetSnapshot, _ w: CGFloat, _ h: CGFloat) {
        let k = Skin.kind(s)
        let cx = w / 2, cy = h / 2, r = min(w, h) / 2 - h * 0.1
        guard s.present else {
            Draw.text(&ctx, "✦", size: h * 0.36, color: .white, bold: true, slant: false, x: cx, baselineY: cy + h * 0.13, align: .center)
            return
        }
        if s.cardTitle != nil, let d = s.cardDaysLeft {
            ring(&ctx, cx: cx, cy: cy, r: r, ratio: Double(s.cardPercent) / 100, width: h * 0.09)
            let big = d < 0 ? "过期" : d == 0 ? "今天" : String(d)
            Draw.text(&ctx, big, size: d > 0 ? h * 0.3 : h * 0.22, color: .white, bold: true, slant: k == .p3, serif: k == .p4,
                      x: cx, baselineY: cy + h * 0.055, align: .center)
            Draw.text(&ctx, d > 0 ? "天" : "截止", size: h * 0.13, color: .white.opacity(0.7), bold: true, slant: false,
                      x: cx, baselineY: cy + h * 0.225, align: .center)
        } else {
            let ratio = s.streakPending ? 0 : min(1, Double(s.streak) / 30)
            ring(&ctx, cx: cx, cy: cy, r: r, ratio: ratio, width: h * 0.09)
            let big = s.streakText
            Draw.text(&ctx, big, size: s.streakPending ? h * 0.2 : h * 0.3, color: .white, bold: true, slant: k == .p3, serif: k == .p4,
                      x: cx, baselineY: cy + h * 0.055, align: .center)
            Draw.text(&ctx, s.streakPending ? "今天" : "天连续", size: h * 0.12, color: .white.opacity(0.7), bold: true, slant: false,
                      x: cx, baselineY: cy + h * 0.225, align: .center)
        }
    }

    /// 单行「清单」：只放最紧的一件事（同一天还有别的截止日就在末尾加「+N」）；没有截止日回落成「✦ 3/5」
    static func inlineAgenda(_ s: VelvetSnapshot) -> String {
        guard s.present else { return "✦ 打开一次靛蓝色房间" }
        guard s.agendaKnown else { return "✦ 打开 App 同步" }
        if let deal = s.agendaDeal, let d = deal.daysLeft, d <= 3 {
            let tag = d < 0 ? "已过截止" : d == 0 ? "今天截止" : "剩\(d)天"
            return "! \(deal.title) · \(tag)"
        }
        let dated = s.openItems.filter { $0.daysLeft != nil }
        if let first = dated.first, let d = first.daysLeft {
            let same = dated.filter { $0.daysLeft == d }.count - 1
            let tag = VelvetSnapshot.deadlineTag(d, compact: true) ?? ""
            return "\(first.title) · \(tag)" + (same > 0 ? " +\(same)" : "")
        }
        if s.todosTotal > 0 { return "✦ \(s.todosDone)/\(s.todosTotal)" }
        return "✦ 今日没有安排"
    }
}
