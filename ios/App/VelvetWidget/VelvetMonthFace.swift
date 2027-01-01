import SwiftUI

// 「月历」（第 47 批 e 重画），逐一对位安卓的 VelvetMonthFace.java；两边都照 App 记录页的月历（components/records/MonthCal.tsx、month.css）：
//   蓝粉  大圆盘和两圈水光，斜的大月份；月相日画成月亮，今天垫一枚粉色尖三角，连着记了几天就连一条线
//   黄    橙色大圆盘，圆角方格；记过的日子右下角一朵小花，今天是柠檬黄的格子
//   红    整块斜着的剪字大数字，今天盖一块红纸；月份写在撕下来的白纸上
//   自定义 圆角卡和圆点（「色调」模式也走这一种）
// 只有数字，不带任何任务标题。中号左边一栏月份、右边整月；大号月份在顶上、整月在下面，就是 App 里那一屏。

// ── 月相 ────────────────────────────────────────────────────────────

/// 和 utils/moonPhase.ts 同一条式子、同一个起点：桌面上的月亮和 App 里永远是同一天
enum Moon {
    /// 2000-01-06 18:14 UTC 的新月
    private static let origin = 947182440000.0
    private static let synodic = 29.530588 * 86400000, mean = 29.530588853 * 86400000

    /// 公历、跟手机的时区走：有人把系统设成佛历或和历，不能用 Calendar.current 算年份
    static let calendar: Calendar = {
        var c = Calendar(identifier: .gregorian)
        c.timeZone = .current
        return c
    }()

    /// 这一天里月亮正好走到：0 新月、1 上弦、2 满月、3 下弦；nil = 都不是
    static func quarter(_ y: Int, _ m: Int, _ d: Int) -> Int? {
        guard let a = calendar.date(from: DateComponents(year: y, month: m, day: d)), let b = calendar.date(byAdding: .day, value: 1, to: a) else { return nil }
        let q = synodic / 4, from = a.timeIntervalSince1970 * 1000 - origin, to = b.timeIntervalSince1970 * 1000 - origin, at = (from / q).rounded(.up)
        return at * q < to ? ((Int(at) % 4) + 4) % 4 : nil
    }

    /// 0 新月 → 0.5 满月 → 1
    static func phase(_ at: Date) -> Double {
        let t = at.timeIntervalSince1970 * 1000 - origin
        return ((t.truncatingRemainder(dividingBy: mean)) + mean).truncatingRemainder(dividingBy: mean) / mean
    }

    /// 离下一次满月还有几天，当天是 0
    static func daysToFull(_ at: Date) -> Int {
        for i in 0..<32 {
            guard let d = calendar.date(byAdding: .day, value: i, to: at) else { break }
            let c = calendar.dateComponents([.year, .month, .day], from: d)
            if quarter(c.year ?? 0, c.month ?? 1, c.day ?? 1) == 2 { return i }
        }
        return 0
    }
}

// ── 版面 ────────────────────────────────────────────────────────────

/// 单位都是格。画的时候用、铺点击区的时候也用（VelvetDayLinks），两边永远对得上。
struct MonthLayout {
    static let week = ["日", "一", "二", "三", "四", "五", "六"]

    let year: Int, month: Int, today: Int
    /// 1 号是周几（0 = 周日）、这个月几天、排几行
    let first: Int, days: Int, rows: Int
    let stack: Bool
    /// 左栏宽（叠放时是整宽）；叠放时顶上那条多高
    let side: CGFloat, band: CGFloat
    /// 格子区左上角、一格多大、周几那行的基线、底下留多少
    let gx: CGFloat, gy: CGFloat, cw: CGFloat, ch: CGFloat, head: CGFloat, foot: CGFloat
    /// 红：整块斜着几度
    let tilt: Double

    init(_ kind: Skin.Kind, _ W: CGFloat, _ H: CGFloat, _ ymd: (y: Int, m: Int, d: Int)) {
        year = ymd.y; month = ymd.m; today = ymd.d
        first = MonthLayout.weekday(ymd.y, ymd.m, 1)
        days = MonthLayout.length(ymd.y, ymd.m)
        rows = (first + days + 6) / 7
        stack = H > W * 0.62
        let padR: CGFloat = kind == .p5 ? 9 : 8, edge: CGFloat = kind == .p3 ? 7 : kind == .p5 ? 11 : 9, n = CGFloat(rows)
        if stack {
            let k = min(W / 390, H / 400), tall: CGFloat = kind == .p3 ? 112 : kind == .p5 ? 92 : 66
            band = max(40, tall * k)
            foot = H > 250 ? 26 : 7
            side = W
            gx = edge + 2
            head = band + 11
        } else {
            band = 0
            foot = kind == .p5 ? 9 : kind == .p3 ? 7 : 6
            // 格子最扁到 1.75 : 1；再宽的地方让给左边
            let most = (H - 24 - foot) / n * 1.75 * 7
            side = max(104, W - padR - most)
            gx = side + 2
            head = kind == .p5 ? 20 : 17
        }
        gy = head + (stack ? 6 : 5)
        cw = (W - padR - gx) / 7
        ch = (H - foot - gy) / n
        tilt = kind != .p5 ? 0 : stack ? -3.2 : -2.2
    }

    /// 第 d 天的格子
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

/// 这个月的几个读数，几套皮肤都要用
private struct MonthRead {
    let marks: Bool
    var kept = 0, next = -1, top = 1
    let sum: String, due: String

    init(_ d: VelvetSnapshot, _ g: MonthLayout) {
        marks = d.monthMarks
        var over = 0
        for i in 1...g.days where marks {
            let n = monthAt(d.monthRec, i)
            if i <= g.today, n > 0 { kept += 1; top = max(top, n) }
            if monthAt(d.monthDue, i) > 0 { if i < g.today { over += 1 } else if next < 0 { next = i } }
        }
        sum = !marks ? "打开一次 App" : kept == 0 ? "还没有记录" : "记了 \(kept) 天"
        due = !marks ? "" : next == g.today ? "今天截止" : next == g.today + 1 ? "明天截止" : next > 0 ? "\(next - g.today) 天后截止" : over > 0 ? "\(over) 天有逾期" : ""
    }
}

private func monthAt(_ v: [Int], _ day: Int) -> Int { day >= 1 && day <= v.count ? v[day - 1] : 0 }

private let monthNames = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"]

extension Face {
    static func calendar(_ ctx: inout GraphicsContext, _ d: VelvetSnapshot, art: UIImage?, _ w: CGFloat, _ h: CGFloat) {
        let s = Skin.of(d), p = Pen(ctx, s, unit: unit(w, h), w, h)
        guard d.present else { notSynced(p); return }
        let kind: Skin.Kind = s.mono ? .plain : s.kind, g = MonthLayout(kind, p.W, p.H, d.ymd), r = MonthRead(d, g)
        switch kind {
        case .p3: waterMonth(p, d, g, r)
        case .p4: discMonth(p, d, g, r)
        case .p5: cutMonth(p, d, g, r)
        case .plain: cardMonth(p, d, g, r)
        }
    }

    /// 点子多大、哪天是要紧的日子：App 里按那天拿的点数算；旧快照没带，就按条数
    private static func share(_ d: VelvetSnapshot, _ r: MonthRead, _ i: Int) -> CGFloat {
        d.monthShare.isEmpty ? CGFloat(monthAt(d.monthRec, i)) / CGFloat(r.top) : CGFloat(monthAt(d.monthShare, i)) / 100
    }

    // ── 蓝粉：P3R 的 CALENDAR ───────────────────────────────────────

    /// 圆盘从亮到深五档、圈、大月份、尖角、周六、周日、今天、月亮、满月上的字
    private static func tide(_ s: Skin, _ pink: Bool) -> [Ink] {
        let v: [UInt32]
        if pink {
            v = s.dark ? [0xc94e8c, 0xa83672, 0x7c1c52, 0x4d0c34, 0x2a051d, 0xffb8da, 0x1f0315, 0xff9ccc, 0xffb6dc, 0xffb59c, 0xff3d98, 0xffdcae, 0x1f0315]
                : [0xff9ccb, 0xff7ab8, 0xdc3a86, 0x98145a, 0x56062f, 0xffd6ea, 0x45052a, 0xffd0e6, 0xffc4e4, 0xffc9a8, 0xff3d98, 0xffe6b8, 0x45052a]
        } else {
            v = s.dark ? [0x4fe3a4, 0x2fc98a, 0x12895f, 0x07554a, 0x032c2e, 0xb8ffe0, 0x02201f, 0x6dffb0, 0x7ff5ff, 0xff8a92, 0xff2f9b, 0xeaff8f, 0x02201f]
                : [0x42a7ff, 0x3594fe, 0x2565d3, 0x0c2a8c, 0x03114e, 0xaae0ff, 0x050543, 0x52f9ff, 0x42feff, 0xff6a80, 0xff2f9b, 0xffe36b, 0x1a1030]
        }
        return v.map { Ink($0) }
    }

    private static func waterMonth(_ p: Pen, _ d: VelvetSnapshot, _ g: MonthLayout, _ r: MonthRead) {
        let s = p.s, W = p.W, H = p.H, c = tide(s, d.skinName == "pink")
        // 底是那一页的水；大圆盘从左上角压下来，外面两圈水光
        p.sea(bubbles: false)
        let cx = g.stack ? W * 0.23 : W * 0.36, cy = g.stack ? H * 0.46 : H * 0.78, rad = g.stack ? max(W * 0.76, H * 0.62) : W * 0.55
        p.fade(Pen.circle(cx, cy, rad), [(c[0], 0), (c[1], 0.16), (c[2], 0.40), (c[3], 0.68), (c[4], 1)], from: .zero, to: CGPoint(x: 0, y: H))
        let halo: [(CGFloat, CGFloat, Double)] = [(4, 7, 0.22), (8.6, 1.1, 0.62), (14.5, 9.5, 0.13), (20, 0.9, 0.34)]
        for h in halo { p.line(Pen.circle(cx, cy, rad + h.0), c[5].alpha(h.2), h.1) }

        let mon = String(g.month), year = String(g.year)
        if g.stack {
            let k = g.band / 112
            // 下个月那枚尖角从右边伸进来
            p.fill(p.block(W - 129 * k, 21 * k, W + 2, -28 * k, W + 2, 124 * k), c[7])
            p.show(String(g.month % 12 + 1), W - 11 * k, 68 * k, Show(face: "blue", size: 46 * k, ink: c[6]), .right)
            p.line(p.block(W - 62 * k, 44 * k, W - 48 * k, 52 * k, W - 62 * k, 60 * k), Ink(0xff3355), 1.8 * k)
            p.show(mon, W * 0.48, 106 * k, Show(face: "blue", size: (mon.count > 1 ? 142 : 150) * k, ink: c[6], gap: -0.05), .mid)
            let word = Show(face: "blue", size: 22.5 * k, ink: .white), e = p.show("CALENDAR", 11, 38 * k, word)
            p.show(year, e, 54 * k, Show(face: "blue", size: 12 * k, ink: .white), .right)
            let prev = p.show(String((g.month + 10) % 12 + 1), 13, 98 * k, Show(face: "blue", size: 46 * k, ink: c[6])) + 6 * k
            p.line(p.block(prev + 14 * k, 74 * k, prev, 82 * k, prev + 14 * k, 90 * k), Ink(0xff3355), 1.8 * k)
            if g.foot > 20 { footLine(p, r, 14, W - 14, H - 10, c[7], c[7]) }
        } else {
            let room = g.side - 8
            let e = p.show("CALENDAR", 11, 22, p.shrink(Show(face: "blue", size: 15.5, ink: .white), "CALENDAR", room - 2))
            p.show(year, e, 31.5, Show(face: "blue", size: 8.5, ink: .white), .right)
            var big = p.shrink(Show(face: "blue", size: 88, ink: c[6], gap: -0.05), mon, room - 3)
            big.size = min(84, big.size)
            p.show(mon, 6, 98, big)
            // 读数：一块青色的签，贴着左边
            let q = p.label(12, c[6]), sum = p.fit(r.sum, q, room - 14), tw = 10 + p.width(sum, q) + 13, ty: CGFloat = 108
            p.fill(p.block(-2, ty, tw, ty, tw - 5, ty + 19, -2, ty + 19), c[7])
            p.left(sum, 10, ty + 14, q)
            if !r.due.isEmpty {
                let u = p.label(12, .white)
                flag(p, 14, H - 19, 4.6, c[7])
                p.left(p.fit(r.due, u, room - 14), 22, H - 14.5, u)
            }
        }

        // 星期、日子
        let hs = min(10, g.cw * 0.31)
        for (i, t) in ["SUN", "MON", "TUE", "WED", "THU", "FRI", "SAT"].enumerated() {
            p.mid(t, g.gx + g.cw * (CGFloat(i) + 0.5), g.head, p.label(hs, i == 0 ? c[9] : i == 6 ? c[8] : .white))
        }
        let size = min(g.ch * 0.56, g.cw * 0.50), lr = min(g.cw, g.ch) * 0.47
        // 先铺月亮和今天那枚尖三角，再走线，最后写字：线压不住字
        for i in 1...g.days {
            let b = g.cell(i), x = b.midX, y = b.minY + g.ch * 0.46
            if let q = Moon.quarter(g.year, g.month, i) { lune(p, q, x, y, lr, c[11], s.dark) }
            if i == g.today {
                let z = min(g.cw / 50, g.ch / 42)
                p.fill(p.block(x, y - 23.5 * z, x + 30 * z, y + 9 * z, x - 35 * z, y + 23 * z), c[10])
            }
        }
        if r.marks { runLine(p, d, g, r, g.ch * 0.93, 1.3) }
        for i in 1...g.days {
            let col = (g.first + i - 1) % 7, q = Moon.quarter(g.year, g.month, i), b = g.cell(i), x = b.midX, y = b.minY + g.ch * 0.46
            let ink: Ink = i == g.today ? .white : q == 2 ? c[12] : col == 0 ? c[9] : col == 6 ? c[8] : .white
            let n = Show(face: "heavy", size: size, ink: ink, slant: 0.2, wide: 1.06), half = i != g.today && (q == 1 || q == 3)
            p.show(String(i), x, y + size * 0.36, n, .mid, ring: half ? c[6] : nil, edge: 2.2)
            if r.marks, monthAt(d.monthDue, i) > 0 { flag(p, x + min(g.cw * 0.47, size * (i > 9 ? 0.92 : 0.66)), b.minY + g.ch * 0.13, min(4.6, g.ch * 0.15), c[7], ring: true) }
        }
    }

    /// 底下一行读数（叠放时）
    private static func footLine(_ p: Pen, _ r: MonthRead, _ x0: CGFloat, _ x1: CGFloat, _ base: CGFloat, _ ink: Ink, _ mark: Ink) {
        p.left(r.sum, x0, base, p.label(12.5, ink))
        if r.due.isEmpty { return }
        let e = p.right(r.due, x1, base, p.label(12.5, p.s.onBg))
        flag(p, e - 8, base - 4.5, 4.8, mark)
    }

    /// 截止那天的小旗。ring = 压在别的东西上，描一圈深的
    private static func flag(_ p: Pen, _ cx: CGFloat, _ cy: CGFloat, _ r: CGFloat, _ ink: Ink, ring: Bool = false) {
        let q = p.block(cx - r * 0.75, cy - r, cx + r, cy - r * 0.72, cx + r * 0.42, cy - r * 0.05, cx + r, cy + r * 0.5, cx - r * 0.38, cy + r * 0.32, cx - r * 0.38, cy + r * 1.15, cx - r * 0.75, cy + r * 1.15)
        if ring, !p.s.mono { p.line(q, p.s.kind == .p3 ? p.s.deep : p.s.kind == .p5 ? .black : p.s.kind == .p4 ? p.s.sheet : p.s.bg, r * 0.55) }
        p.fill(q, ink)
    }

    /// 月亮上的坑：x、y、半径，按半径 21 的月亮量的
    static let pits: [(CGFloat, CGFloat, CGFloat)] = [(-9, -8, 5.2), (8.5, -11, 3), (11, 5.5, 5.6), (-4, 10.5, 3.6), (-14.5, 5, 2.2)]

    /// 这一天的月亮：亮面、暗面和坑；新月只留一道边（calArt.tsx 的 Lune）
    private static func lune(_ p: Pen, _ q: Int, _ cx: CGFloat, _ cy: CGFloat, _ r: CGFloat, _ lit: Ink, _ dark: Bool) {
        let k = r / 21, all = Pen.circle(cx, cy, r)
        if q == 2 { p.fill(Pen.circle(cx, cy, 25 * k), lit.alpha(0.22)) }
        p.fill(all, (dark ? Ink(0x011614) : Ink(0x030830)).alpha(0.62))
        p.line(all, q == 0 ? lit.alpha(0.55) : Ink(0xc8d4ff).alpha(0.34), 1)
        if q == 0 { return }
        p.save()
        p.c.clip(to: all)
        // 上弦亮右边、下弦亮左边；明暗界线微微鼓出去一点
        if q == 1 { p.c.clip(to: p.rect(cx - 1, cy - r, cx + r, cy + r)) } else if q == 3 { p.c.clip(to: p.rect(cx - r, cy - r, cx + 1, cy + r)) }
        p.fill(all, lit)
        let pit = dark ? Ink(0x467814).alpha(0.32) : Ink(0xb07600).alpha(0.30)
        for o in pits { p.fill(Pen.circle(cx + o.0 * k, cy + o.1 * k, o.2 * k), pit) }
        p.restore()
    }

    /// 记过的日子：连着几天就连一条线，点子的大小是那天的多少，要紧的那天点子变成星
    private static func runLine(_ p: Pen, _ d: VelvetSnapshot, _ g: MonthLayout, _ r: MonthRead, _ dy: CGFloat, _ w: CGFloat) {
        let u = min(1, min(g.cw / 48, g.ch / 40) + 0.16), last = min(g.days, g.today)
        guard last >= 1 else { return }
        for i in 1...last where monthAt(d.monthRec, i) > 0 {
            let b = g.cell(i), x = b.midX, y = b.minY + dy, col = (g.first + i - 1) % 7
            // 这一行里往右接着的那天也记了：连过去；行首、行末伸到格子边上，看得出接着上一行
            if i < g.today, monthAt(d.monthRec, i + 1) > 0 { p.fill(p.rect(x, y - w / 2, x + (col == 6 ? g.cw / 2 : g.cw), y + w / 2), .white) }
            if col == 0, i > 1, monthAt(d.monthRec, i - 1) > 0 { p.fill(p.rect(x - g.cw / 2, y - w / 2, x, y + w / 2), .white) }
        }
        for i in 1...last where monthAt(d.monthRec, i) > 0 {
            let b = g.cell(i), x = b.midX, y = b.minY + dy
            if d.monthStar.contains(i) { p.fill(Pen.star(x, y, 7.6 * u, 5, 0.46, 0), .white) } else { p.fill(Pen.circle(x, y, (2.5 + 2.25 * share(d, r, i)) * u), .white) }
        }
    }

    // ── 黄：P4R 的合体预报 ──────────────────────────────────────────

    private static func discMonth(_ p: Pen, _ d: VelvetSnapshot, _ g: MonthLayout, _ r: MonthRead) {
        let s = p.s, W = p.W, H = p.H, n = s.dark
        let a = Ink(n ? 0x100ab4 : 0xffad0c), b = Ink(n ? 0x0c069c : 0xff9b00), rim = Ink(n ? 0x2747c8 : 0xfff200), ink = n ? Ink.white : Ink(0x35281a)
        let tile = (n ? Ink(0x6062e2) : Ink(0xfff6d0)).alpha(0.44), full = Ink(n ? 0x5b5de0 : 0xfff7d6), chip = n ? Ink(0x4846c4).alpha(0.62) : Ink(0xfff6d0).alpha(0.55)
        let lemon = Ink(n ? 0xe6fb3c : 0xfff200), lemonInk = Ink(n ? 0x2e330b : 0x2e2b20), sun = Ink(n ? 0xff6a94 : 0xd01c26), sat = Ink(n ? 0x4fe9f0 : 0x0b6f9c)
        let badge = Ink(n ? 0x2a1090 : 0xe06a00), petal = Ink(n ? 0xb7b0ff : 0xfff3c4), due = Ink(n ? 0xe0365a : 0xc0131e)
        // 黄底上一只橙色大圆盘，边上一圈柠檬黄；盘里斜着分两种深浅
        let cx = g.stack ? W * 0.5 : g.gx + g.cw * 3.5, cy = H * 0.60, rad = g.stack ? max(W * 0.64, H * 0.56) : g.cw * 3.5 + 42, all = Pen.circle(cx, cy, rad)
        p.fill(p.rect(0, 0, W, H), Ink(n ? 0x1b0f5c : 0xffd900))
        p.save()
        p.c.clip(to: all)
        p.fill(all, a)
        p.fill(p.block(cx + rad, cy - rad, cx + rad, cy + rad, cx - rad, cy + rad), b)
        // 盘底浅浅一个斜的大月份
        p.show(String(g.month), W - 6, H - 6, Show(face: "yellow", size: g.stack ? H * 0.56 : H * 0.96, ink: n ? Ink(0x4660ff).alpha(0.26) : Ink(0xffe23c).alpha(0.30), slant: 0.2), .right)
        p.restore()
        p.line(Pen.circle(cx, cy, rad - 3), rim, 6)

        let name = monthNames[max(0, min(11, g.month - 1))], year = String(g.year)
        if g.stack {
            let k = max(0.62, g.band / 66), t = Show(face: "yellow", size: 29 * k, ink: ink), y = Show(face: "yellow", size: 13 * k, ink: ink)
            let w = p.width(year, y) + 7 * k + p.width(name, t), base = g.band - 15 * k
            p.show(name, p.show(year, (W - w) / 2, base, y) + 7 * k, base, t)
            if g.foot > 20 {
                let e = p.left(r.sum, 20, H - 10, p.label(12.5, ink))
                if !r.due.isEmpty {
                    flag(p, e + 16, H - 14.5, 4.8, due)
                    p.left(r.due, e + 25, H - 10, p.label(12.5, ink))
                }
            }
        } else {
            let room = g.side - 18, y: CGFloat = 102, q = p.label(12.5, ink)
            p.show(year, 12, 25, Show(face: "yellow", size: 12, ink: ink))
            p.show(name, 11, 48, p.shrink(Show(face: "yellow", size: 25, ink: ink), name, room - 2))
            // 读数：一朵小花，旁边写着
            bloom(p, 21, y - 4.5, 9, badge, petal)
            p.left(p.fit(r.sum, q, room - 20), 34, y, q)
            if !r.due.isEmpty {
                flag(p, 21, y + 19.5, 5, due)
                p.left(p.fit(r.due, q, room - 20), 34, y + 24, q)
            }
        }

        let gap = min(1.9, g.cw * 0.06), hs = min(10.5, g.cw * 0.33)
        for (i, t) in ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].enumerated() {
            let x = g.gx + g.cw * CGFloat(i)
            p.fill(Pen.round(x + gap, g.head - hs * 0.98, x + g.cw - gap, g.head + hs * 0.36, 3.4), chip)
            p.show(t, x + g.cw / 2, g.head, Show(face: "flare", size: hs, ink: i == 0 ? sun : i == 6 ? sat : ink), .mid)
        }
        let size = min(g.ch * 0.74, g.cw * 0.62)
        for i in 1...g.days {
            let col = (g.first + i - 1) % 7, tone = col == 0 ? sun : col == 6 ? sat : ink, c = g.cell(i).insetBy(dx: gap, dy: gap), now = i == g.today
            let kept = r.marks && i <= g.today && monthAt(d.monthRec, i) > 0
            if i <= g.today { p.fill(Pen.round(c.minX, c.minY, c.maxX, c.maxY, min(7.5, c.height * 0.26)), now ? lemon : kept ? full : tile) }
            p.show(String(i), c.midX - 0.5, c.midY + size * 0.33, Show(face: "flare", size: size, ink: now ? lemonInk : i > g.today ? tone.alpha(0.55) : tone, slant: 0.18), .mid)
            if kept {
                let q = min(g.cw, g.ch) * (0.17 + 0.05 * share(d, r, i)), x = c.maxX - q * 0.5, y = c.maxY - q * 0.5
                if d.monthStar.contains(i) {
                    p.fill(Pen.circle(x, y, q), lemonInk)
                    p.fill(Pen.star(x, y, q * 0.86, 4, 0.34, 0), lemon)
                } else { bloom(p, x, y, q, badge, petal) }
            }
            if r.marks, monthAt(d.monthDue, i) > 0 { flag(p, c.minX + 2, c.maxY - 2.5, min(4.8, g.ch * 0.15), due, ring: true) }
        }
    }

    /// P4R 每格右下角那朵六瓣小花
    private static func bloom(_ p: Pen, _ cx: CGFloat, _ cy: CGFloat, _ r: CGFloat, _ badge: Ink, _ petal: Ink) {
        p.fill(Pen.circle(cx, cy, r), badge)
        for i in 0..<6 {
            let a = CGFloat.pi / 3 * CGFloat(i) + 0.26, x = cos(a) * r, y = sin(a) * r
            p.dash(cx + x * 0.30, cy + y * 0.30, cx + x * 0.62, cy + y * 0.62, petal, r * 0.30)
        }
    }

    // ── 红：P5R 的 CALENDAR ─────────────────────────────────────────

    private static func cutMonth(_ p: Pen, _ d: VelvetSnapshot, _ g: MonthLayout, _ r: MonthRead) {
        let W = p.W, H = p.H, num = Ink(0xd8d8d8), red = Ink(0xd40000), sat = Ink(0x00c4d0), black = Ink(0x050000), shade = Ink(0x2a0006)
        p.fill(p.rect(0, 0, W, H), Ink(0x090100))
        p.fill(p.block(W * 0.52, 0, W * 0.74, 0, W * 0.66, H, W * 0.46, H), shade)
        p.fill(p.block(W * 0.86, 0, W + 2, 0, W + 2, H * 0.7), shade)

        let name = String(monthNames[max(0, min(11, g.month - 1))].prefix(3)).uppercased(), year = String(g.year)
        if g.stack {
            let k = g.band / 92, pw = 246 * k, x = W - pw
            p.fill(p.block(x, 0, x + pw * 0.62, 0, x + pw * 0.67, 17 * k, x + pw * 0.72, 0, W + 2, 0, W + 2, 56 * k, x + pw * 0.42, 70 * k, x + pw * 0.16, 92 * k), .white)
            p.show(name, x + pw * 0.60, 51 * k, Show(face: "red", size: 40 * k, ink: black, wide: 0.84), .mid)
            p.save()
            p.turn(-3, 20, 40 * k)
            p.show(year, 13, 50 * k, Show(face: "red", size: 32 * k, ink: num, wide: 0.72))
            p.restore()
            if g.foot > 20 { footLine(p, r, 14, W - 14, H - 9, .white, .white) }
        } else {
            let w = g.side - 4, low: CGFloat = 54
            p.fill(p.block(-2, -2, w * 0.34, -2, w * 0.40, 8, w * 0.47, -2, w, -2, w * 0.90, low * 0.72, w * 0.44, low * 0.80, w * 0.30, low, -2, low * 0.86), .white)
            p.show(name, 11, 34, p.shrink(Show(face: "red", size: 32, ink: black, wide: 0.84), name, w - 24))
            p.save()
            p.turn(-4, 20, 76)
            p.show(year, 12, 80, Show(face: "red", size: 25, ink: num, wide: 0.72))
            p.restore()
            // 读数：一条白纸
            let q = p.label(12, black), sum = p.fit(r.sum, q, g.side - 24), tw = 12 + p.width(sum, q) + 11, ty: CGFloat = 98
            p.fill(p.block(-2, ty + 2.5, tw, ty, tw - 4, ty + 20, -2, ty + 22), .white)
            p.left(sum, 12, ty + 15, q)
            if !r.due.isEmpty {
                let u = p.label(12, .white)
                flag(p, 16, ty + 36, 5, .white)
                p.left(p.fit(r.due, u, g.side - 30), 25, ty + 40.5, u)
            }
        }

        // 整块斜着写；点击区还是正的，差不到半格
        p.save()
        p.turn(g.tilt, g.gx + g.cw * 3.5, (g.gy + H - g.foot) / 2)
        let hs = min(13, g.cw * 0.40)
        // 星期是大小写混着剪的
        for (i, t) in ["SuN", "MoN", "TUE", "WeD", "THu", "FRi", "SAT"].enumerated() {
            p.show(t, g.gx + g.cw * (CGFloat(i) + 0.5), g.head + CGFloat((i * 2) % 3 - 1) * hs * 0.07, Show(face: "red", size: hs, ink: i == 0 ? red : i == 6 ? sat : num, wide: 0.72), .mid)
        }
        let size = min(g.ch * 0.92, g.cw * 0.95)
        for i in 1...g.days {
            let col = (g.first + i - 1) % 7, b = g.cell(i), l = b.minX, t = b.minY
            if i == g.today { p.fill(p.block(l - 1, t + g.ch * 0.24, l + g.cw * 0.92, t - g.ch * 0.06, l + g.cw + 1.5, t + g.ch * 0.70, l + g.cw * 0.14, t + g.ch * 0.98), red) }
            p.show(String(i), b.midX, t + g.ch * 0.43 + size * 0.36, Show(face: "red", size: size, ink: i == g.today ? black : col == 0 ? red : col == 6 ? sat : num, wide: 0.70), .mid)
        }
        if r.marks { runLine(p, d, g, r, g.ch * 0.93, 1.5) }
        for i in 1...g.days where r.marks && monthAt(d.monthDue, i) > 0 {
            let b = g.cell(i)
            flag(p, b.minX + g.cw * (i > 9 ? 0.95 : 0.80), b.minY + g.ch * 0.06, min(4.8, g.ch * 0.15), .white, ring: true)
        }
        p.restore()
    }

    // ── 自定义：圆角卡和圆点 ────────────────────────────────────────

    private static func cardMonth(_ p: Pen, _ d: VelvetSnapshot, _ g: MonthLayout, _ r: MonthRead) {
        let s = p.s, W = p.W, H = p.H, small = String(monthNames[max(0, min(11, g.month - 1))].prefix(3)).uppercased() + " \(g.year)"
        let rest = s.mono ? s.soft : Ink(s.dark ? 0xff8fa0 : 0xf2506c)
        if !s.mono { p.rings() }
        if g.stack {
            p.mid(small, W / 2, g.band * 0.40, p.label(max(8.5, g.band * 0.17), s.soft))
            p.mid("\(g.year) 年 \(g.month) 月", W / 2, g.band * 0.80, p.label(min(20, g.band * 0.34), s.ink))
            if g.foot > 20 { footLine(p, r, 16, W - 16, H - 10, s.onBg, s.urgent) }
        } else {
            p.left(small, 15, 27, p.label(10.5, s.soft))
            let e = p.left(String(g.month), 13, 68, p.label(44, s.hero)), q = p.label(12.5, s.ink), y: CGFloat = 100
            p.left("月", e + 3, 67, p.label(17, s.ink))
            p.fill(Pen.circle(18, y - 4.4, 3), s.accent)
            p.left(p.fit(r.sum, q, g.side - 32), 27, y, q)
            if !r.due.isEmpty {
                flag(p, 18.5, y + 18.5, 4.8, s.urgent)
                p.left(p.fit(r.due, q, g.side - 32), 27, y + 23, q)
            }
        }
        for i in 0..<7 { p.mid(MonthLayout.week[i], g.gx + g.cw * (CGFloat(i) + 0.5), g.head, p.label(min(10.5, g.cw * 0.36), i == 0 || i == 6 ? rest : s.soft)) }
        let size = min(min(g.ch * 0.54, g.cw * 0.48), 17)
        for i in 1...g.days {
            let col = (g.first + i - 1) % 7, b = g.cell(i), x = b.midX, t = b.minY, now = i == g.today, kept = r.marks && i <= g.today && monthAt(d.monthRec, i) > 0
            if now {
                let m = max(1.5, (g.cw - g.ch * 1.35) / 2)
                p.fill(Pen.round(b.minX + m, t + 0.6, b.maxX - m, t + g.ch - 0.6, min(9, g.ch * 0.3)), s.mono ? Ink.white.alpha(0.28) : s.bg.mix(s.accent, s.dark ? 0.28 : 0.16))
            }
            p.mid(String(i), x, t + g.ch * 0.42 + size * 0.36, p.label(size, now ? s.hero : col == 0 || col == 6 ? rest : s.ink))
            if kept { p.fill(Pen.circle(x, t + g.ch * 0.84, (1.1 + 1.3 * share(d, r, i)) * min(1.5, g.ch / 24)), s.accent) }
            if kept, d.monthStar.contains(i) { p.fill(Pen.circle(x + size * 0.76, t + g.ch * 0.16, min(2.6, g.ch * 0.09)), s.star) }
            if r.marks, monthAt(d.monthDue, i) > 0 { flag(p, x - size * 0.98, t + g.ch * 0.22, min(4, g.ch * 0.14), s.urgent) }
        }
    }
}
