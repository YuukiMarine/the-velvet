import SwiftUI

// 「清单」（第 47 批 e 重排），逐一对位安卓的 VelvetListFace.java。
//
// 作者：字和空隙都太大，4×2 只放得下两三条，以前那样的疏密才对。现在一行 18 点起，中号排得下六条（有大事时一条大事加五条）；
// 样子跟 App 里的列表走：不再垫一整张白纸，字直接写在底上，下一件该做的那条亮起来——
//   蓝粉  从左边伸进来的白条、上沿一道粉；其余白字写在水里
//   黄    奶油卡上一条深灰带，上绿下红
//   红    黑底上一条红纸；其余白字
//   自定义 淡淡一条强调色（「色调」模式也走这一种：系统只认明暗）
// 唯一把任务标题摆上桌面的组件（其余只出数字），组件描述里写明了会显示标题。

/// 每一行摆在哪（第 38 批 jj）：画和点用同一份，永远对得上（VelvetTickButtons 按它铺点击区）
struct AgendaRows {
    /// 勾选框那一列从 x0 往右占多宽、「撤回」那一列从 x1 往左占多宽
    static let tickW: CGFloat = 26, undoW: CGFloat = 46
    /// 一行最矮几点：再矮手指就点不准了
    private static let least: CGFloat = 18
    /// 列表从 from 起；任务从 top 起，每行 pitch 高
    let x0: CGFloat, x1: CGFloat, from: CGFloat, top: CGFloat, pitch: CGFloat
    /// BIG DEAL 那条
    let dealT: CGFloat, dealB: CGFloat
    /// 露出来几条、里面还没做完的几条（刚勾完、停在原地的不算）、下面还能排几条做完的；next = 亮起来的是哪条，-1 = 没有
    let shown: Int, open: Int, old: Int, next: Int

    init(_ d: VelvetSnapshot, _ W: CGFloat, _ H: CGFloat, unit: CGFloat, square: Bool) {
        x0 = square ? 9 : 12
        x1 = W - (square ? 10 : 13)
        from = square ? 33 : 31
        let least = AgendaRows.least / unit, room = H - 6 - from, deal = d.agendaDeal != nil
        let slots = max(1, Int((room / least + 0.04).rounded(.down))), rows = deal ? max(1, slots - 1) : slots
        let items = d.agendaKnown ? d.agendaItems : []
        shown = min(items.count, rows)
        open = items.prefix(shown).filter { !$0.ticked }.count
        old = min(d.agendaDone.count, rows - shown)
        next = items.prefix(shown).firstIndex { !$0.ticked } ?? -1
        // 东西少的时候一行松一点，但不摊满整块
        let lines = CGFloat(max(1, shown + old) + (deal ? 1 : 0))
        pitch = min(room / lines, max(least, 23.5))
        dealT = from
        dealB = from + pitch - 1.5
        top = deal ? from + pitch : from
    }

    func mid(_ i: Int) -> CGFloat { top + pitch * (CGFloat(i) + 0.5) }
}

extension Face {
    /// 一行字用的几种颜色：写在底上、写在亮起来的那条上，各一份
    struct Tone {
        let text: Ink, soft: Ink, hot: Ink, box: Ink, full: Ink, mark: Ink
    }

    static func tone(_ s: Skin, lit: Bool) -> Tone {
        if s.mono { return Tone(text: s.ink, soft: s.soft, hot: s.ink, box: .white, full: .white, mark: .white) }
        switch s.kind {
        case .p3:
            return lit ? Tone(text: s.ink, soft: s.soft, hot: s.urgent, box: s.accent, full: s.accent, mark: s.onAccent)
                : Tone(text: .white, soft: s.foam.mix(.white, 0.35), hot: Ink(s.dark ? 0xff9dc0 : 0xffc0d8), box: s.foam, full: s.foam, mark: s.deep)
        case .p4:
            if !lit { return Tone(text: s.ink, soft: s.soft, hot: s.urgent, box: s.dark ? s.soft : s.ink, full: Ink(0x55c34f), mark: .white) }
            return s.dark ? Tone(text: s.onAccent, soft: Ink(0x5a4a10), hot: Ink(0xa3200c), box: s.onAccent, full: Ink(0x2f8a2b), mark: .white)
                : Tone(text: Ink(0xffe52e), soft: Ink(0xcfc69a), hot: Ink(0xffb060), box: Ink(0xffe52e), full: Ink(0x55c34f), mark: .white)
        case .p5:
            return lit ? Tone(text: .white, soft: Ink(0xffd2cf), hot: .white, box: .white, full: .black, mark: .white)
                : Tone(text: s.onBg, soft: s.onBgSoft, hot: Ink(0xff5a60), box: s.onBg, full: s.accent, mark: s.onAccent)
        case .plain:
            return Tone(text: s.ink, soft: s.soft, hot: s.urgent, box: s.accent, full: s.accent, mark: s.onAccent)
        }
    }

    static func agenda(_ ctx: inout GraphicsContext, _ d: VelvetSnapshot, art: UIImage?, _ w: CGFloat, _ h: CGFloat) { agendaList(ctx, d, w, h, false) }
    static func agendaSquare(_ ctx: inout GraphicsContext, _ d: VelvetSnapshot, art: UIImage?, _ w: CGFloat, _ h: CGFloat) { agendaList(ctx, d, w, h, true) }

    private static func agendaList(_ ctx: GraphicsContext, _ d: VelvetSnapshot, _ w: CGFloat, _ h: CGFloat, _ square: Bool) {
        let k = unit(w, h, square: square), s = Skin.of(d), p = Pen(ctx, s, unit: k, w, h)
        guard d.present else { notSynced(p); return }
        let W = p.W, H = p.H, g = AgendaRows(d, W, H, unit: k, square: square)
        p.backdrop(84, 30)
        if !s.mono {
            // 蓝粉：列表那一截把水压暗一档，白字才稳；黄：列表垫一张奶油卡；红：星只垫在抬头后面，列表那一截是黑的
            switch s.kind {
            case .p3: p.fill(p.rect(0, g.from - 2, W, H), s.deep.alpha(0.34))
            case .p4: p.fill(Pen.round(5, g.from - 3, W - 5, H - 3, 13), s.sheet)
            case .p5:
                let night = Pen.rough(-8, g.from - 2, W + 8, H + 10, 5, 23)
                p.fill(night, .black)
                // 两道暗红：条目少的时候下面不是一整块死黑
                p.save()
                p.c.clip(to: night)
                for x in [CGFloat(0.40), 0.78] { p.fill(Pen.slab(W * (x - 0.10), 0, W * (x + 0.14), H, W * 0.10), Ink(0x2a0006)) }
                p.restore()
            case .plain: break
            }
        }
        agendaHead(p, d, g, square)
        let size: CGFloat = square ? 12 : 12.5
        guard d.agendaKnown, d.agendaDeal != nil || !d.agendaItems.isEmpty || g.old > 0 else { empty(p, d, g); return }
        if let deal = d.agendaDeal { dealRow(p, deal, g) }
        for i in 0..<(g.shown + g.old) {
            let on = i == g.next
            if on { lamp(p, g, i) } else if i + 1 < g.shown + g.old, i + 1 != g.next {
                let y = g.top + g.pitch * CGFloat(i + 1)
                p.dash(g.x0 + 2, y, g.x1, y, (s.kind == .p3 || s.kind == .p5 || s.mono ? Ink.white : s.ink).alpha(0.14), 0.7)
            }
            let t = tone(s, lit: on)
            if i < g.shown { itemRow(p, d.agendaItems[i], g.x0, g.x1, g.mid(i), size, t, tag: on && !square) } else { gone(p, d.agendaDone[i - g.shown], g.x0, g.x1, g.mid(i), size, t) }
        }
        if d.agendaItems.isEmpty, g.old == 0 {
            p.left(d.todosTotal > 0 ? "其余都做完了" : "今天没有别的安排", g.x0 + 3, g.mid(0) + 4.2, p.note(12, tone(s, lit: false).soft))
        }
    }

    // ── 抬头 ────────────────────────────────────────────────────────

    /// 一行说完：2/5、任务条、宣告卡还剩几天
    private static func agendaHead(_ p: Pen, _ d: VelvetSnapshot, _ g: AgendaRows, _ square: Bool) {
        let s = p.s, W = p.W, base: CGFloat = 22
        if d.todosTotal <= 0 {
            let ymd = d.ymd, e = p.left("\(ymd.m) 月 \(ymd.d) 日", g.x0, base - 0.5, p.label(15, s.onBg))
            p.left(weekday(ymd), e + 7, base - 0.5, p.label(12, s.onBgSoft))
            if !square { countdown(p, d, e + 40, base - 1.5) }
            return
        }
        var x = p.left("\(d.todosDone)/\(d.todosTotal)", g.x0, base + 1, p.num(square ? 21 : 23, s.hero)) + 9
        let all = d.agendaKnown && d.agendaLeft == 0
        // 排不下全部：说一声还剩几件
        let say = all ? (square ? "都做完了" : "今天的都做完了") : d.agendaKnown && d.agendaLeft > g.open ? "还剩 \(d.agendaLeft) 件" : "今日任务"
        x = p.left(say, x, base - 1.5, p.label(12, s.onBg)) + 10
        let e = square ? W - 11 : countdown(p, d, x + 46, base - 1.5)
        if e - x > 24 { p.bar(x, base - 8.6, e - x, 6, pct(d), onBg: true) }
    }

    /// 宣告卡：名字 + 剩 12 天，贴着右边写；返回从哪儿开始的
    @discardableResult
    private static func countdown(_ p: Pen, _ d: VelvetSnapshot, _ least: CGFloat, _ base: CGFloat) -> CGFloat {
        let s = p.s, e = p.W - 13
        guard d.hasCard else { return e }
        let q = p.label(11, s.onBg), u = p.user(11, s.onBgSoft), tail = d.cardDaysLeft.map(leftText) ?? "\(d.cardPercent)%"
        if e - p.width(tail, q) < least { return e }
        var x = p.right(tail, e, base, q)
        let t = p.fit(d.cardTitle, u, min(96, x - 5 - least))
        if t.count > 1 { x = p.right(t, x - 5, base, u) }
        return x - 10
    }

    // ── 一行 ────────────────────────────────────────────────────────

    /// 下一件该做的：整条亮起来
    private static func lamp(_ p: Pen, _ g: AgendaRows, _ i: Int) {
        let s = p.s, t = g.top + g.pitch * CGFloat(i) + 0.5, b = t + g.pitch - 1, r = p.W - 7
        switch s.mono ? .plain : s.kind {
        case .p3:
            p.fill(Pen.round(-12, t - 1.6, r + 1.4, b - 1, 4), s.due)
            p.fill(Pen.round(-12, t, r, b, 4), s.dark ? Ink(0xe9fff6) : .white)
        case .p4:
            p.fill(p.rect(5, t, r, b), s.dark ? s.accent : Ink(0x332e2a))
            p.fill(p.rect(5, t, r, t + 1.1), Ink(0x74d63c))
            p.fill(p.rect(5, b - 1.1, r, b), Ink(0xe5243a))
        case .p5:
            p.fill(Pen.rough(-6, t - 1, r + 2, b + 1.5, 3.4, 17), .white)
            p.fill(Pen.rough(-6, t, r, b + 0.5, 3, 19), s.accent)
        case .plain:
            p.fill(Pen.round(6, t, r, b, 7), s.mono ? Ink.white.alpha(0.17) : s.bg.mix(s.accent, s.dark ? 0.24 : 0.13))
            p.fill(Pen.round(6, t + 3, 8.6, b - 3, 2), s.accent)
        }
    }

    /// 勾选框、标题、右边是计次和截止。刚勾完的划掉，最右边是「撤回」
    private static func itemRow(_ p: Pen, _ it: VelvetAgendaItem, _ x0: CGFloat, _ x1: CGFloat, _ cy: CGFloat, _ size: CGFloat, _ t: Tone, tag: Bool) {
        let s = p.s, base = cy + size * 0.35, narrow = x1 - x0 < 170, can = !it.id.isEmpty
        var e = x1, x = x0 + 20
        if can { listTick(p, x0 + 7, cy, 6, done: it.ticked, count: it.target > 1, CGFloat(it.count) / CGFloat(max(1, it.target)), t) } else {
            p.bullet(x0 + 6, cy, 4.2, it.important)
            x = x0 + 16
        }
        if it.fresh {
            let w = p.chipWidth("撤回", 10.5)
            p.chip("撤回", x1 - w + 2, cy, 10.5, s.track, s.ink, 6)
            e = x1 - w - 5
        } else if let n = it.daysLeft, !narrow || n <= 0 {
            // 窄的地方截止只在来不及的时候说，标题要紧
            let dl = narrow ? (n < 0 ? "逾期" : "今天") : VelvetSnapshot.deadlineTag(n) ?? ""
            e = p.right(dl, e, base, p.label(size - 2, n <= 0 ? t.hot : t.soft)) - 7
        } else if it.daysLeft == nil, !it.with.isEmpty, !narrow {
            e = p.right(it.with, e, base, p.user(size - 2, it.nudged ? t.hot : t.soft)) - 7
        } else if tag, it.target <= 1, s.kind != .plain, !s.mono {
            e = p.right("NEXT", e, base, p.num(size - 2, s.kind == .p3 ? s.due : t.text)) - 7
        }
        if it.target > 1 { e = p.right("\(it.count)/\(it.target)", e, base, p.num(size - 0.5, it.bumped ? t.full : t.soft)) - 7 }
        if it.important, !it.ticked, can {
            // 重要：每套皮肤自己的符号。写在红条上的星得换成白的才看得见
            if s.kind == .p5, !s.mono { p.fill(Pen.penta(x + 3.6, cy, 4.9), t.box) } else if s.kind == .p4, !s.mono, t.text != s.ink { p.fill(Pen.spark(x + 3.6, cy, 5.4), t.text) } else { p.bullet(x + 3.6, cy, 3.8, true) }
            x += 11
        }
        let u = p.user(size, it.ticked ? t.soft : t.text), to = p.left(p.fit(it.title, u, e - x), x, base, u)
        if it.ticked { p.dash(x - 0.6, cy + 0.6, to + 1.4, cy + 0.6, t.soft, 1.4) }
    }

    /// 今天做完的一条：淡一档，只留个勾。点它和点标题一样，打开 App
    private static func gone(_ p: Pen, _ title: String, _ x0: CGFloat, _ x1: CGFloat, _ cy: CGFloat, _ size: CGFloat, _ t: Tone) {
        var v = Path()
        v.addLines([CGPoint(x: x0 + 3.2, y: cy + 0.3), CGPoint(x: x0 + 6, y: cy + 3.1), CGPoint(x: x0 + 11.4, y: cy - 3.3)])
        p.line(v, t.full.alpha(0.85), 2)
        let u = p.user(size, t.text.alpha(0.55))
        p.left(p.fit(title, u, x1 - x0 - 20), x0 + 20, cy + size * 0.35, u)
    }

    /// 勾选框：蓝粉斜框、黄 / 自定义圆圈、红方框。计次的里面从底下往上按进度填，中间一个「＋」
    static func listTick(_ p: Pen, _ cx: CGFloat, _ cy: CGFloat, _ r: CGFloat, done: Bool, count: Bool, _ part: CGFloat, _ t: Tone) {
        let kind = p.s.kind
        let box = kind == .p3 ? Pen.slab(cx - r, cy - r, cx + r, cy + r, 3) : kind == .p5 ? Pen.rough(cx - r, cy - r, cx + r, cy + r, 1.4, 33) : Pen.circle(cx, cy, r)
        if done {
            p.fill(box, t.full)
            var v = Path()
            v.addLines([CGPoint(x: cx - 3, y: cy + 0.2), CGPoint(x: cx - 0.8, y: cy + 2.4), CGPoint(x: cx + 3.3, y: cy - 2.5)])
            // 色调模式里框和勾都是白的：勾从框里挖出来
            if p.s.mono { p.cut { p.line(v, .white, 1.9) } } else { p.line(v, t.mark, 1.9) }
            return
        }
        if count, part > 0 {
            p.save()
            p.c.clip(to: box)
            p.fill(p.rect(cx - r, cy + r - 2 * r * min(1, part), cx + r, cy + r), t.full.alpha(0.38))
            p.restore()
        }
        p.line(box, t.box, 1.6)
        if count {
            p.dash(cx - 2.6, cy, cx + 2.6, cy, t.box, 1.5)
            p.dash(cx, cy - 2.6, cx, cy + 2.6, t.box, 1.5)
        }
    }

    /// BIG DEAL：列表最上面一条。底下一根细线 = 立项到截止走了多少
    private static func dealRow(_ p: Pen, _ d: VelvetAgendaDeal, _ g: AgendaRows) {
        let s = p.s, l = g.x0 - 3, r = g.x1 + 4, t = g.dealT, b = g.dealB, cy = (t + b) / 2 - (d.timeUsed != nil ? 1 : 0), base = cy + 4.3
        let plate: Ink, on: Ink, run: Ink, shape: Path
        if s.mono { plate = Ink.white.alpha(0.26); on = .white; run = .white } else {
            switch s.kind {
            case .p3: plate = s.deep.alpha(0.72); on = .white; run = s.sheetLine
            case .p5: plate = s.sheet; on = s.ink; run = s.accent
            case .p4: plate = s.dark ? s.track : Ink(0xffe08a); on = s.ink; run = s.dark ? s.accent : Ink(0xc25a00)
            case .plain: plate = s.accent; on = s.onAccent; run = s.onAccent
            }
        }
        switch s.kind {
        case .p3: shape = Pen.slab(l, t, r, b, 5)
        case .p5: shape = Pen.rough(l, t, r, b, 2.6, 11)
        default: shape = Pen.round(l, t, r, b, 7)
        }
        p.fill(shape, plate)
        if let used = d.timeUsed {
            let q = CGFloat(max(0, min(100, used))) / 100
            p.save()
            p.c.clip(to: shape)
            p.fill(p.rect(l, b - 2, r, b), run.alpha(0.28))
            p.fill(p.rect(l, b - 2, l + (r - l) * q, b), run)
            p.restore()
        }
        let narrow = r - l < 180
        var e = r - 8
        if let n = d.daysLeft {
            let lb = narrow ? (n > 0 ? "\(n) 天" : n == 0 ? "今天" : "逾期") : n > 0 ? "剩 \(n) 天" : n == 0 ? "今天截止" : "已过截止"
            let hot = s.mono || s.kind == .plain ? on : s.kind == .p3 ? tone(s, lit: false).hot : s.urgent
            e = p.right(lb, e, base - 0.3, p.label(11, n <= 2 ? hot : on)) - 8
        }
        if d.total > 0, !narrow { e = p.right("\(d.done)/\(d.total)", e, base, p.num(12, on.alpha(0.8))) - 8 }
        let x = p.left("BIG", l + 9, base - 0.3, p.num(10.5, run)) + 6, u = p.user(12.5, on)
        p.left(p.fit(d.title, u, e - x), x, base, u)
    }

    private static func empty(_ p: Pen, _ d: VelvetSnapshot, _ g: AgendaRows) {
        // 快照里最多带十二条：全在桌面上勾完了、后面还有的，请人进 App
        let t = tone(p.s, lit: false), cy = (g.from + p.H - 5) / 2, more = d.agendaKnown && d.agendaLeft > 0, done = d.agendaKnown && d.todosTotal > 0 && !more
        let a = p.label(14, t.text), n = p.note(11.5, t.soft)
        let big = more ? "还有 \(d.agendaLeft) 件" : done ? "今天的都做完了" : d.nothing
        let sub = more ? "打开 App 接着做" : !d.agendaKnown ? "任务就会出现在这里" : done ? "歇一会儿吧" : "去添一件今天要做的事"
        var x = g.x0 + 3
        if done, g.x1 - g.x0 > 150 {
            p.bullet(x + 6, cy - 6, 7, true)
            x += 20
        }
        p.left(p.fit(big, a, g.x1 - x), x, cy - 1, a)
        p.left(p.fit(sub, n, g.x1 - x), x, cy + 16, n)
    }
}
