import SwiftUI

// 「日期牌」（第 48 批 b）：首页右上角那块日期牌，排法、大小、颜色都是 date.css 里的数，一格对一格，一个不改。
// 逐一对位安卓的 VelvetDateFace.java，坐标也是同一份。
//
// 安卓那块是透明的，直接贴在壁纸上；iPhone 的组件一定有圆角框，留白只会是一块空板，所以这里把框当成屏幕的右上角：
// 底下铺首页的背景，蓝的海浪、黄的胶囊从右边伸进来（安卓那边因为没有「屏幕边」，一个淡掉、一个收圆）。
// 「色调」「透明」模式下系统把底抽走、只认深浅，走自定义那种排法的单色版。

private typealias Sines = (y: CGFloat, list: [(CGFloat, CGFloat, CGFloat)])

extension Face {
    static func date(_ ctx: inout GraphicsContext, _ d: VelvetSnapshot, art: UIImage?, _ w: CGFloat, _ h: CGFloat) { board(ctx, d, w, h, false) }
    static func dateSquare(_ ctx: inout GraphicsContext, _ d: VelvetSnapshot, art: UIImage?, _ w: CGFloat, _ h: CGFloat) { board(ctx, d, w, h, true) }
    static func spokenDate(_ d: VelvetSnapshot) -> String { Moment(d).spokenDay }

    private static func board(_ ctx: GraphicsContext, _ d: VelvetSnapshot, _ w: CGFloat, _ h: CGFloat, _ square: Bool) {
        let s = Skin.of(d), p = Pen(ctx, s, unit: unit(w, h, square: square), w, h), n = Moment(d), W = p.W, H = p.H
        switch s.mono ? .plain : s.kind {
        case .p3:
            let c = seaInk(s, d.skinName == "pink", n.shadow)
            if n.shadow {
                p.fade(p.rect(0, 0, W, H), [(Ink(0x1c9a2a), 0), (Ink(0x04260b), 1)], from: .zero, to: CGPoint(x: 0, y: H))
            } else { p.sea(bubbles: false) }
            // 右边贴着框；左边从哪儿起：大的留出海浪淡进来的那一截，小的只留到日期为止
            let from = square ? tideLeft(p, n) - 6 : 14, k = W / (222 - from)
            put(p, k, W - 222 * k, (H - 74 * k) / 2) { tideBoard(p, d, n, c) }
        case .p4:
            p.line(Pen.circle(6, H + 6, H * 0.52), s.veil, 17)
            p.line(Pen.circle(6, H + 6, H * 0.78), s.veil, 17)
            window(p, W - (square ? 30 : 74), square ? H * 0.40 : H * 0.42, square ? 76 : 112)
            let k = square ? W / 216 : H / 124
            put(p, k, W - 208 * k, (H - 124 * k) / 2) { capsuleBoard(p, n) }
        case .p5:
            let red = Ink(0xc00008)
            p.fill(p.block(W * 0.50, -2, W * 0.80, -2, W * 0.62, H + 2, W * 0.30, H + 2), red)
            p.fill(p.block(W * 0.88, -2, W + 2, -2, W + 2, H * 0.62), Ink(0x6f6b66))
            p.burst(W * 0.22, H * 0.56, square ? 0.72 : 0.92, square ? 1 : 1.3)
            for i in 0..<7 { for j in 0..<(7 - i) { p.fill(Pen.circle(5 + CGFloat(i) * 6.4, 5 + CGFloat(j) * 6.4, 1.5), Ink(0, 0, 0, 0.35)) } }
            let k = square ? (W - 12) / 189 : (H - 14) / 140
            put(p, k, (W - 189 * k) / 2 + 7 * k, (H - 140 * k) / 2 + 4 * k) { clipBoard(p, n) }
        case .plain:
            if !s.mono { p.rings() }
            let k = square ? (W - 22) / 158 : (H - 30) / 92
            put(p, k, (W - 158 * k) / 2, (H - 92 * k) / 2) { plainBoard(p, n) }
        }
    }

    /// 稿子里的一格 = 框里的 k 格，原点挪到 x、y
    private static func put(_ p: Pen, _ k: CGFloat, _ x: CGFloat, _ y: CGFloat, _ draw: () -> Void) {
        p.save()
        p.c.translateBy(x: x, y: y)
        p.c.scaleBy(x: k, y: k)
        draw()
        p.restore()
    }

    /// 天上是什么，一行话；天气放旧了的，写明是几点的
    private static func line(_ n: Moment) -> String { n.old.isEmpty ? n.say : n.say + " · " + n.old.replacingOccurrences(of: " 的天气", with: "") }

    // ── 蓝粉：海浪 ──────────────────────────────────────────────────

    /// 四张浪，从后往前，上沿和下沿：水位，再加几个起伏（振幅、几个波、相位）
    private static let laps: [(top: Sines, foot: Sines)] = [
        (top: (18, [(4.4, 1, 0.9), (1.8, 2, 2)]), foot: (52, [(2.2, 1, 2)])),
        (top: (38, [(1.5, 1, 0)]), foot: (65, [(3.2, 1, 3.6), (1.7, 2, 1)])),
        (top: (25, [(4.4, 1, 3.4), (1.5, 3, 1)]), foot: (57, [(2.2, 1, 4)])),
        (top: (44, [(2.8, 2, 1.2), (1.6, 1, 4)]), foot: (59, [(2.2, 1, 1), (1.5, 2, 3)])),
    ]

    private static func surge(_ i: Int) -> Path {
        func y(_ e: Sines, _ x: CGFloat) -> CGFloat {
            var v = e.y
            for s in e.list { v += s.0 * sin(CGFloat.pi * 2 * s.1 * (x / 222) + s.2) }
            return v
        }
        var pts: [CGPoint] = []
        for j in stride(from: CGFloat(-6), through: 252, by: 3) { pts.append(CGPoint(x: j, y: y(laps[i].top, j))) }
        for j in stride(from: CGFloat(252), through: -6, by: -3) { pts.append(CGPoint(x: j, y: y(laps[i].foot, j))) }
        return Pen.poly(pts)
    }

    /// 字外面一圈深水色的光：几圈由粗到细、由淡到浓叠出来
    private static func lit(_ p: Pen, _ t: String, _ x: CGFloat, _ base: CGFloat, _ f: Show, _ glow: Ink, _ side: Pen.Side = .left) {
        for (w, a) in [(CGFloat(9), 0.16), (6.4, 0.24), (4.2, 0.34), (2.4, 0.46)] {
            var g = f
            g.ink = glow.alpha(a)
            p.show(t, x, base, g, side, ring: glow.alpha(a), edge: w)
        }
        p.show(t, x, base, f, side)
    }

    private static func sayFont(_ p: Pen, _ n: Moment, _ ink: Ink) -> Show { p.shrink(Show(face: "heavy", size: 11, ink: ink), line(n), 76) }
    private static let digits = Show(face: "blue", size: 32, ink: .white, slant: 0.105, gap: -0.03), slash = Show(face: "blue", size: 32, ink: .white, slant: 0.105, wide: 0.8)

    /// 从右往左排：天上那一格有多宽 → 星期的右边 → 日、斜杠、月的左边
    private static func tideAt(_ p: Pen, _ n: Moment) -> (sky: CGFloat, right: CGFloat, day: CGFloat, bar: CGFloat, month: CGFloat) {
        let sky = max(35, p.width(line(n), sayFont(p, n, .white))), right = 222 - 12.3 - sky - 9, day = right - 31 - p.width(String(n.day), digits)
        let w = p.width("/", slash), bar = day - 2.6 - w - w * 0.125
        return (sky, right, day, bar, bar - 1.6 - w * 0.125 - p.width(String(n.month), digits))
    }
    private static func tideLeft(_ p: Pen, _ n: Moment) -> CGFloat { tideAt(p, n).month }

    private static func tideBoard(_ p: Pen, _ d: VelvetSnapshot, _ n: Moment, _ c: [Ink]) {
        let word = n.shadow ? "DARKHOUR" : n.dow == 0 || n.dow == 6 ? "WEEKEND" : "WEEKDAY", w = (0..<4).map { surge($0) }
        var t = Show(face: "narrow", size: 44, ink: c[0])
        t.wide = 196 / max(1, p.width(word, t))
        // 浪和泡在水里的字画在一层上，左边一起淡掉
        let was = p.c
        was.drawLayer { layer in
            p.c = layer
            p.fill(w[0], c[2].alpha(0.5))
            p.fill(w[1], c[5].alpha(0.42))
            p.show(word, 26, 43, t)
            p.fill(w[2], c[3].alpha(0.84))
            p.save()
            p.c.clip(to: w[2])
            t.ink = c[1].alpha(0.72)
            p.show(word, 26, 43, t)
            p.restore()
            p.fill(w[3], c[4])
            p.c.blendMode = .destinationIn
            p.fade(p.rect(-12, -6, 258, 80), [(Ink.clear, 0), (Ink.black, 1)], from: CGPoint(x: 6.7, y: 0), to: CGPoint(x: 53.3, y: 0))
        }
        p.c = was

        let pink = d.skinName == "pink", glow = c[7], gold = Ink(0xffe31a), tri = n.dow == 0 ? Ink(0xf0412a) : n.dow == 6 ? Ink(pink ? 0xa80e5a : 0x2ea0ee) : c[8]
        let at = tideAt(p, n), cx = 222 - 13 - at.sky / 2
        p.fill(Pen.circle(cx, 28.5, 17.5), gold)
        p.fill(Pen.circle(cx, 28.5, 15.5), c[9])
        if let i = n.icon { glyph(p, i, cx, 28.5, 26, .white, gold) } else { orbMoon(p, n.phase, cx, 28.5, 15, gold, c[9]) }
        lit(p, line(n), cx + 0.2, 59, sayFont(p, n, gold), glow, .mid)
        p.fill(p.block(at.right - 27, 10.8, at.right, 10.8, at.right - 13.5, 32.8), tri)
        p.mid(MonthLayout.week[n.dow], at.right - 13.5, 23, p.label(13, .white))
        lit(p, String(n.month), at.month, 36, digits, glow)
        lit(p, "/", at.bar, 36, slash, glow)
        lit(p, String(n.day), at.day, 36, digits, glow)
        lit(p, n.slot, at.right - 0.4, 55.2, Show(face: "heavy", size: 14, ink: c[6]), glow, .right)
    }

    // ── 黄：胶囊 ────────────────────────────────────────────────────

    private static func capsuleBoard(_ p: Pen, _ n: Moment) {
        let fill = Ink(0xfbef08), rim = Ink(0xfdf20a), ink = Ink(0x3c3c39), dim = Ink(0x504200).alpha(0.2)
        let week = n.dow == 6 ? Ink(0x0d8a84) : n.dow == 0 ? Ink(0xd8402c) : ink
        // 右头伸出框外
        let cap = Pen.round(0, 9, 250, 35, 13)
        p.fade(cap, [(fill, 0), (fill, 0.4), (Ink(0xb9ad0c), 1)], from: .zero, to: CGPoint(x: 208, y: 0))
        p.save()
        p.c.clip(to: cap)
        p.fill(p.block(163, 35, 196.3, 9, 250, 9, 250, 35), dim)
        p.restore()
        // 四分之一圆托着时段
        var q = Path()
        q.move(to: CGPoint(x: 58, y: 40))
        q.addLine(to: CGPoint(x: 116, y: 40))
        q.addLine(to: CGPoint(x: 116, y: 84))
        for i in 0...20 {
            let a = CGFloat.pi / 2 * CGFloat(i) / 20
            q.addLine(to: CGPoint(x: 116 - 58 * sin(a), y: 40 + 44 * cos(a)))
        }
        q.closeSubpath()
        p.fill(q, fill)
        p.save()
        p.c.clip(to: q)
        p.fill(p.block(63.2, 84, 119.5, 40, 116, 40, 116, 84), dim)
        p.restore()

        let num = Show(face: "yday", size: 38, ink: ink, gap: -0.02), bar = Show(face: "yday", size: 19, ink: ink), wk = Show(face: "heavy", size: 14.5, ink: week)
        let xs = 20 + p.width(String(n.month), num) + 3, xd = xs + p.width("/", bar) + 2.2, xw = xd + p.width(String(n.day), num) + 11 - 6.1, cj = "（\(MonthLayout.week[n.dow])）"
        p.show(String(n.month), 20, 35.2, num, ring: rim, edge: 5.2)
        p.show("/", xs, 35.2, bar, ring: rim, edge: 5.2)
        p.show(String(n.day), xd, 35.2, num, ring: rim, edge: 5.2)
        p.show(cj, xw, 27.3, wk, ring: rim, edge: 5.2)
        p.show(String(dayNames[n.dow].prefix(3)), xw + p.width(cj, wk) - 2.9, 27.3, wk, ring: rim, edge: 5.2)
        let sl = Show(face: "heavy", size: n.slot.count > 2 ? 18.6 : 23, ink: ink)
        p.show(n.slot, 113, 65.2 + sl.size * 0.37, sl, .right, ring: rim, edge: 5.2)

        // 圆盘：沿对角线分两种深浅，图形的右下半边暗一档
        let cx: CGFloat = 150, cy: CGFloat = 68, half = p.block(178, 40, 178, 96, 122, 96)
        p.fill(Pen.circle(cx, cy, 28), fill)
        p.fill(Pen.circle(cx, cy, 23.5), Ink(0x42423f))
        p.save()
        p.c.clip(to: Pen.circle(cx, cy, 23.7))
        p.fill(half, Ink(0x33332f))
        if let i = n.icon { glyph(p, i, cx, cy, 38, Ink(0xe9e9e4), Ink(0xff9d0a)) } else { orbMoon(p, n.phase, cx, cy, 15, Ink(0xffe600), Ink(0x6b6a62)) }
        p.c.clip(to: half)
        if let i = n.icon { glyph(p, i, cx, cy, 38, Ink(0xb6b6b2), Ink(0xc77a08)) } else { orbMoon(p, n.phase, cx, cy, 15, Ink(0xc7b300), Ink(0x53534c)) }
        p.restore()

        let say = line(n), f = p.shrink(Show(face: "heavy", size: 12.5, ink: ink), say, 150), x = p.show(say, 190, 114.7, f, .right, ring: rim, edge: 5.2) - 12.5
        p.fill(Pen.circle(x, 109.7, 7.5), rim)
        p.fill(Pen.star(x, 109.7, 5, 4, 0.34, 0), ink)
    }

    // ── 红：叠着贴的剪字 ────────────────────────────────────────────

    private static func clipBoard(_ p: Pen, _ n: Moment) {
        // 后面那张白纸：月亮或天气
        p.fill(p.block(98, 12, 173.4, 0, 180, 36, 106.2, 50), .white)
        if let i = n.icon { glyph(p, i, 153, 23, 34, .black, .black) } else {
            orbMoon(p, n.phase, 153, 23, 17, .white, .black)
            p.line(Pen.circle(153, 23, 15.5), .black, 3)
        }
        let say = line(n), q = p.shrink(Show(face: "heavy", size: 11.5, ink: .white, gap: 0.02), say, 84), w = p.width(say, q) + 16, x0 = 178 - w
        p.save()
        p.turn(-9, 178 - w / 2, 117.3)
        p.fill(p.block(x0, 110.2, 178 - w * 0.02, 108, 178, 125.1, x0 + w * 0.03, 126.6), .black)
        p.show(say, x0 + 8, 121.2, q)
        p.restore()

        p.save()
        p.turn(-13, 72, 81.6)
        for i in 0..<4 { cutWord(p, n, i) }
        p.restore()

        let sl = Show(face: "heavy", size: 19, ink: .black), sw = p.width(n.slot, sl) + 18
        p.save()
        p.turn(-19, 2 + sw / 2, 114.5)
        p.fill(p.block(2, 102.6, 2 + sw, 101, 2 + sw * 0.97, 128, 2 + sw * 0.03, 126.4), .white)
        p.show(n.slot, 11.2, 122.2, sl)
        p.restore()
    }

    /// 同一组字印四遍：最外一圈白、一圈黑、星期那圈白（周六青、周日红）、字面。相邻的描边连成一整块，不会互相咬掉
    private static func cutWord(_ p: Pen, _ n: Moment, _ pass: Int) {
        let c: Ink = pass == 0 || pass == 2 ? .white : .black, lip = n.dow == 6 ? Ink(0x12e6f5) : n.dow == 0 ? Ink(0xff2a2a) : Ink.white
        let big: CGFloat = pass == 0 ? 17 : pass == 1 ? 10 : 0, small: CGFloat = pass == 0 ? 14 : pass == 1 ? 9 : pass == 2 ? 4.5 : 0, pad: CGFloat = pass == 0 ? 7 : pass == 1 ? 3.5 : 0
        if pass < 3 {
            p.show(String(n.month), 4.1, 60.1, Show(face: "yellow", size: 38, ink: c, slant: 0.249), ring: big > 0 ? c : nil, edge: big, join: .miter)
            p.show(String(n.day), 50, 62.1, Show(face: "red", size: 63, ink: c, wide: 0.9, gap: -0.035), ring: big > 0 ? c : nil, edge: big, join: .miter)
            p.save()
            p.turn(-16, 29, 65.25)
            p.fill(p.rect(6 - pad, 63 - pad, 52 + pad, 67.5 + pad), c)
            p.restore()
        }
        ransom(p, dayNames[n.dow], MonthLayout.week[n.dow], pass == 2 ? lip : c, small)
    }

    /// 勒索信字的随机数：由词本身算出来，和网页端（p5r/Ransom.tsx）、安卓逐个字母一样
    private struct Dice {
        private var h: UInt32 = 2166136261
        init(_ t: String) { for u in t.utf16 { h = (h ^ UInt32(u)) &* 16777619 } }
        mutating func roll() -> Double {
            h = (h ^ (h >> 15)) &* 2246822507
            h = (h ^ (h >> 13)) &* 3266489909
            h ^= h >> 16
            return Double(h) / 4294967296
        }
    }

    private static func ransom(_ p: Pen, _ en: String, _ cj: String, _ ink: Ink, _ edge: CGFloat) {
        let faces: [(String, Double, Bool)] = [("slab", 0.94, true), ("narrow", 1.02, false), ("red", 0.86, true), ("yellow", 1.06, false), ("slab", 1, false)]
        var r = Dice(en), last = -1
        let fs = min(20, 126 / (CGFloat(en.count) * 0.7 + 1.15)), base = 66.5 + fs * 1.06
        var x: CGFloat = 46.2
        for (i, c) in en.enumerated() {
            var f = Int(r.roll() * Double(faces.count))
            if f == last { f = (f + 1) % faces.count }
            last = f
            let small = faces[f].2 && i > 0 && r.roll() < 0.42
            if i > 0 { _ = r.roll() } // 网页那边这里掷一次「要不要连纸剪下来」，日期牌上都不要
            let ch = small ? String(c).lowercased() : String(c), k = i == 0 ? 1.22 : 0.9 + r.roll() * 0.24
            let size = CGFloat((faces[f].1 * k * 100).rounded() / 100) * fs, dy = CGFloat((r.roll() - 0.5) * 0.14) * size, turn = (r.roll() - 0.5) * 11
            let q = Show(face: faces[f].0, size: size, ink: ink), w = p.width(ch, q)
            x += size * 0.012
            p.save()
            p.c.translateBy(x: 0, y: dy)
            p.turn(turn, x + w / 2, base - size * 0.35)
            p.show(ch, x, base, q, ring: edge > 0 ? ink : nil, edge: edge, join: .miter)
            p.restore()
            x += w + size * 0.012
        }
        let size = fs * 0.95
        x += size * 0.18
        p.save()
        p.turn(7, x + size / 2, base - size * 0.35)
        p.show(cj, x - 0.7, base - size * 0.05, Show(face: "heavy", size: size, ink: ink), ring: edge > 0 ? ink : nil, edge: edge, join: .miter)
        p.restore()
    }

    // ── 自定义：首页那张卡右上角的「25 / DEC / FRI」 ─────────────────

    private static let months = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"]

    private static func plainBoard(_ p: Pen, _ n: Moment) {
        let s = p.s, day = String(n.day), big = Show(face: "heavy", size: 66, ink: s.ink), t = Show(face: "heavy", size: 13.5, ink: s.mono ? s.ink : s.onAccent), say = line(n)
        let x: CGFloat = 7, rx = x + p.width(day, big) + 9
        p.show(day, x, 55, big)
        p.show(months[n.month - 1], rx, 24, Show(face: "heavy", size: 19, ink: s.ink))
        p.show(String(dayNames[n.dow].prefix(3)), rx, 45, Show(face: "heavy", size: 19, ink: s.mono ? s.soft : n.dow == 0 ? Ink(0xe5484d) : n.dow == 6 ? s.accent : s.soft))
        p.fill(Pen.round(rx, 52, rx + p.width(n.slot, t) + 15, 70, 9), s.mono ? Ink.white.alpha(0.26) : s.accent)
        p.show(n.slot, rx + 7.5, 66, t)
        plainOrb(p, n, 17, 78, 11)
        p.show(say, 32, 82, p.shrink(Show(face: "heavy", size: 12, ink: s.ink), say, 118))
    }
}
