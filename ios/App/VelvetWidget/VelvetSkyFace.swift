import SwiftUI

// 「此刻」（第 47 批 e）：几点、几号、周几、这会儿算哪一段、天上是什么——首页右上角那块日期牌搬到桌面上
// （components/home/DateCard.tsx、date.css），逐一对位安卓的 VelvetSkyFace.java：
//   蓝粉  海浪从右边漫过来，WEEKDAY / WEEKEND 泡在水里；月亮旁边数着离满月的天数；影时间里整块变绿
//   黄    胶囊从右边伸进来，四分之一圆托着时段，圆盘里是月亮或天气，背后一片天
//   红    月、日、星期是叠着贴的剪字，天画在后面那张白纸上，时段另贴一条
//   自定义 圆角卡（「色调」模式也走这一种）
//
// 【时间】iOS 的组件没有会自己走的钟：时间线每分钟一帧（VelvetMomentProvider），时间直接画进画布。
// 【时段、月相】按手机的钟自己算，和 App 同一套规则（utils/dayTime.ts、utils/moonPhase.ts）。
// 【天气】App 取到时带过来的，或者组件自己取的（VelvetSky，两份挑新的那份）。首页那块点成「月相」又没开自己取的、没配天气的、
// 隔了六小时以上的，都画月亮；放旧了的写明是几点的（平时一小时，自己取的两小时）。

/// 画的时候要知道的几样
struct Moment {
    let month: Int, day: Int, dow: Int
    let clock: String, slot: String
    /// 影时间
    let shadow: Bool
    let phase: Double
    /// 天气；nil = 画月亮
    let icon: String?
    /// 一行的说法；旧了的话是几点的
    let say: String, old: String

    private static let moons = ["新月", "娥眉月", "上弦月", "盈凸月", "满月", "亏凸月", "下弦月", "残月"]
    /// 一天分成几段：从几点起
    private static let slots: [(Int, String)] = [(0, "深夜"), (5, "清晨"), (9, "上午"), (12, "中午"), (14, "下午"), (17, "傍晚"), (19, "夜晚"), (22, "深夜")]

    init(_ d: VelvetSnapshot) {
        let c = Moon.calendar.dateComponents([.month, .day, .weekday, .hour, .minute], from: d.now)
        month = c.month ?? 1
        day = c.day ?? 1
        dow = (c.weekday ?? 1) - 1
        let h = c.hour ?? 0, min = c.minute ?? 0
        // 十二小时还是二十四小时跟系统设置走
        let twelve = DateFormatter.dateFormat(fromTemplate: "j", options: 0, locale: .current)?.contains("a") ?? false
        clock = twelve ? String(format: "%d:%02d", h % 12 == 0 ? 12 : h % 12, min) : String(format: "%02d:%02d", h, min)
        shadow = Moment.dark(d, dow, h)
        slot = shadow ? "影时间" : Moment.slots.last { h >= $0.0 }?.1 ?? "深夜"
        phase = Moon.phase(Moon.calendar.date(bySettingHour: 12, minute: 0, second: 0, of: d.now) ?? d.now)
        let age = d.skyAt.map { d.now.timeIntervalSince($0) } ?? .infinity
        if let w = d.skyIcon, let at = d.skyAt, age >= -3600, age < 6 * 3600 {
            icon = w
            say = (d.skyText.isEmpty ? "" : d.skyText + " ") + "\(d.skyTemp)°"
            let t = Moon.calendar.dateComponents([.hour, .minute], from: at)
            old = age > d.skyStale ? String(format: "%d:%02d 的天气", t.hour ?? 0, t.minute ?? 0) : ""
        } else {
            icon = nil
            old = ""
            let eighth = Int((phase * 8).rounded())
            if Skin.kind(d) == .p3 {
                let left = Moon.daysToFull(d.now)
                say = left == 0 ? "FULL" : eighth % 4 == 2 ? "HALF \(left)" : "LIMIT \(left)"
            } else {
                say = "\(Moment.moons[eighth % 8]) \(Int(((1 - cos(2 * Double.pi * phase)) / 2 * 100).rounded()))%"
            }
        }
    }

    /// constants 里的 isInShadowTime：同日窗口，或者跨夜窗口（凌晨算前一天的）
    private static func dark(_ d: VelvetSnapshot, _ dow: Int, _ h: Int) -> Bool {
        let days = d.shadowDays, s = d.shadowFrom, e = d.shadowTo
        if days.isEmpty { return false }
        if s < e { return days.contains(dow) && h >= s && h < e }
        return (h >= s && days.contains(dow)) || (h < e && days.contains((dow + 6) % 7))
    }

    /// 「日期牌」读屏念的那一句：没有钟，不念几点
    var spokenDay: String { "\(month) 月 \(day) 日，星期\(MonthLayout.week[dow])，\(slot)，\(icon != nil ? say : Moment.moons[Int((phase * 8).rounded()) % 8])" }

    /// 读屏念的那一句
    var spoken: String { "\(month) 月 \(day) 日，星期\(MonthLayout.week[dow])，\(clock)，\(slot)，\(icon != nil ? say : Moment.moons[Int((phase * 8).rounded()) % 8])" }
}

let dayNames = ["SUNDAY", "MONDAY", "TUESDAY", "WEDNESDAY", "THURSDAY", "FRIDAY", "SATURDAY"]

extension Face {
    static func moment(_ ctx: inout GraphicsContext, _ d: VelvetSnapshot, art: UIImage?, _ w: CGFloat, _ h: CGFloat) { sky(ctx, d, w, h, false) }
    static func momentSquare(_ ctx: inout GraphicsContext, _ d: VelvetSnapshot, art: UIImage?, _ w: CGFloat, _ h: CGFloat) { sky(ctx, d, w, h, true) }
    static func spokenMoment(_ d: VelvetSnapshot) -> String { Moment(d).spoken }

    private static func sky(_ ctx: GraphicsContext, _ d: VelvetSnapshot, _ w: CGFloat, _ h: CGFloat, _ square: Bool) {
        let s = Skin.of(d), p = Pen(ctx, s, unit: unit(w, h, square: square), w, h), n = Moment(d), H = p.H
        switch s.mono ? .plain : s.kind {
        case .p3:
            tideSky(p, d, n, square)
            p.show(n.clock, square ? 9 : 13, square ? H * 0.5 + 19 : H - 21, Show(face: "blue", size: square ? 45 : 72, ink: .white))
        case .p4:
            capsuleSky(p, n, square)
            p.show(n.clock, square ? 11 : 15, H * 0.5 + (square ? 17 : 42), Show(face: "ynum", size: square ? 47 : 61, ink: Ink(s.dark ? 0xfff7d0 : 0x2f2f2b)))
        case .p5:
            let x: CGFloat = square ? 11 : 13, base = square ? H - 12 : H * 0.5 + 32, size: CGFloat = square ? 41 : 51
            clipSky(p, n, square, x, base, size)
            p.save()
            p.turn(-5, x, base)
            p.show(n.clock, x, base, Show(face: "red", size: size, ink: .white, wide: 0.74))
            p.restore()
        case .plain:
            cardSky(p, n, square)
            p.show(n.clock, square ? 12 : 15, H * 0.5 + (square ? 18 : 32), Show(face: "heavy", size: square ? 46 : 66, ink: s.ink))
        }
    }

    // ── 圆盘里的东西 ────────────────────────────────────────────────

    static func orbMoon(_ p: Pen, _ phase: Double, _ cx: CGFloat, _ cy: CGFloat, _ r: CGFloat, _ lit: Ink, _ shade: Ink) {
        p.fill(Pen.circle(cx, cy, r), shade)
        let rx = max(0.01, abs(CGFloat(cos(2 * Double.pi * phase))) * r), waxing = phase < 0.5, gibbous = phase > 0.25 && phase < 0.75
        // 外缘半圆 + 明暗界线那条椭圆弧：都拿折线描，四十段看不出棱
        var q = Path()
        let n = 20, side: CGFloat = waxing ? 1 : -1, back: CGFloat = gibbous ? -side : side
        var pts: [CGPoint] = []
        for i in 0...n {
            let a = CGFloat.pi * CGFloat(i) / CGFloat(n)
            pts.append(CGPoint(x: cx + side * sin(a) * r, y: cy - cos(a) * r))
        }
        for i in 0...n {
            let a = CGFloat.pi * CGFloat(i) / CGFloat(n)
            pts.append(CGPoint(x: cx + back * sin(a) * rx, y: cy + cos(a) * r))
        }
        q.addLines(pts)
        q.closeSubpath()
        p.fill(q, lit)
    }

    /// 云（WeatherGlyph.tsx 的 CLOUD，32 格一幅）。at 把 32 格里的点换到画布上
    private static func glyphCloud(_ p: Pen, _ x0: CGFloat, _ y0: CGFloat, _ u: CGFloat, _ dx: CGFloat, _ dy: CGFloat, _ k: CGFloat, _ ink: Ink) {
        var q = Path()
        func ball(_ x: CGFloat, _ y: CGFloat, _ r: CGFloat) {
            q.addEllipse(in: CGRect(x: x0 + (dx + (x - r) * k) * u, y: y0 + (dy + (y - r) * k) * u, width: 2 * r * k * u, height: 2 * r * k * u))
        }
        ball(9, 17, 5)
        ball(15.9, 14, 6.6)
        ball(22.7, 16.7, 5.35)
        q.addRect(CGRect(x: x0 + (dx + 9 * k) * u, y: y0 + (dy + 15 * k) * u, width: 13.7 * k * u, height: 7 * k * u))
        p.fill(q, ink)
    }

    /// 天气图形：和 App 里同一套（components/sky/WeatherGlyph.tsx）
    static func glyph(_ p: Pen, _ icon: String, _ cx: CGFloat, _ cy: CGFloat, _ size: CGFloat, _ ink: Ink, _ hot: Ink) {
        let u = size / 32, x0 = cx - size / 2, y0 = cy - size / 2
        func at(_ x: CGFloat, _ y: CGFloat) -> CGPoint { CGPoint(x: x0 + x * u, y: y0 + y * u) }
        func dash(_ a: CGFloat, _ b: CGFloat, _ c: CGFloat, _ d: CGFloat, _ i: Ink, _ w: CGFloat) { p.dash(x0 + a * u, y0 + b * u, x0 + c * u, y0 + d * u, i, w * u) }
        func cloud(_ dx: CGFloat, _ dy: CGFloat, _ k: CGFloat, _ i: Ink) { glyphCloud(p, x0, y0, u, dx, dy, k, i) }
        func dot(_ x: CGFloat, _ y: CGFloat, _ r: CGFloat, _ i: Ink) { p.fill(Pen.circle(x0 + x * u, y0 + y * u, r * u), i) }
        switch icon {
        case "clear-day":
            for i in 0..<8 {
                let a = CGFloat(i) * .pi / 4, x = cos(a), y = sin(a)
                dash(16 + x * 9.5, 16 + y * 9.5, 16 + x * 13.5, 16 + y * 13.5, hot, 2.4)
            }
            dot(16, 16, 7, hot)
        case "clear-night":
            var m = Path()
            m.move(to: at(22.4, 21.6))
            m.addCurve(to: at(8.1, 21), control1: at(18.5, 26.3), control2: at(11.4, 26.2))
            m.addCurve(to: at(18.6, 6.6), control1: at(4.4, 14.8), control2: at(9.2, 6.2))
            m.addCurve(to: at(22.4, 21.6), control1: at(13.4, 11.2), control2: at(15.2, 20.2))
            m.closeSubpath()
            p.fill(m, ink)
            let c = at(25, 12)
            p.fill(Pen.star(c.x, c.y, 4.2 * u, 4, 0.34, 0), hot)
        case "partly": dot(21.5, 11, 5.4, hot); cloud(-1.5, 2.5, 0.94, ink)
        case "cloudy": cloud(3, -3, 0.72, hot); cloud(0, 2, 1, ink)
        case "overcast": cloud(2, -3.5, 0.8, ink.alpha(ink.a * 0.62)); cloud(-1, 2.5, 0.94, ink)
        case "rain":
            cloud(0, -3, 0.94, ink)
            for (i, x) in [CGFloat(9.5), 16, 22.5].enumerated() { let y: CGFloat = i == 1 ? 22 : 23; dash(x, y, x - 2, y + 6, hot, 2.4) }
        case "heavy-rain":
            cloud(0, -4, 0.94, ink)
            for (i, x) in [CGFloat(8), 12.5, 17, 21.5, 26].enumerated() { let y = 20 + CGFloat(i % 2) * 1.5; dash(x, y, x - 2.4, y + 8, hot, 2.2) }
        case "thunder":
            cloud(0, -4.5, 0.94, ink)
            p.fill(Pen.poly([at(17.5, 18), at(11, 26.5), at(15.6, 26.5), at(13.8, 32), at(21, 23), at(16.2, 23)]), hot)
        case "snow":
            cloud(0, -4, 0.94, ink)
            for (x, y) in [(CGFloat(10), CGFloat(25)), (16, 27.5), (22, 25)] {
                dash(x - 3, y, x + 3, y, hot, 1.9); dash(x, y - 3, x, y + 3, hot, 1.9)
                dash(x - 2.1, y - 2.1, x + 2.1, y + 2.1, hot, 1.9); dash(x - 2.1, y + 2.1, x + 2.1, y - 2.1, hot, 1.9)
            }
        case "fog":
            cloud(0, -5, 0.9, ink)
            for i in 0..<3 { let k = CGFloat(i); dash(5 + k * 1.5, 22 + k * 4, 27 - k * 1.5, 22 + k * 4, hot, 2.4) }
        case "haze":
            dot(16, 13, 6, hot)
            for i in 0..<3 { let k = CGFloat(i); dash(4 + k * 2, 22 + k * 4, 28 - k * 2, 22 + k * 4, ink, 2.6) }
        case "wind":
            var a = Path(), b = Path()
            a.move(to: at(3, 11)); a.addLine(to: at(19, 11))
            a.addCurve(to: at(19, 3), control1: at(24.4, 11), control2: at(24.4, 3))
            a.addCurve(to: at(15, 7), control1: at(16.8, 3), control2: at(15, 4.8))
            b.move(to: at(3, 18)); b.addLine(to: at(23, 18))
            b.addCurve(to: at(23, 24.8), control1: at(27.6, 18), control2: at(27.6, 24.8))
            b.addCurve(to: at(19.6, 21.4), control1: at(21.1, 24.8), control2: at(19.6, 23.3))
            p.line(a, ink, 2.6 * u)
            p.line(b, hot, 2.6 * u)
            dash(3, 25, 14, 25, ink, 2.6)
        default: // 认不出来：温度计，不画问号
            p.fill(Pen.round(x0 + 13 * u, y0 + 4 * u, x0 + 19 * u, y0 + 21 * u, 3 * u), ink)
            dot(16, 24, 6, hot)
            p.fill(Pen.round(x0 + 14.6 * u, y0 + 9 * u, x0 + 17.4 * u, y0 + 22 * u, 1.4 * u), hot)
        }
    }

    // ── 蓝粉：海浪 ──────────────────────────────────────────────────

    /// 一道边：水位，再加几个起伏（振幅、几个波、相位）
    private typealias Edge = (y: CGFloat, sines: [(CGFloat, CGFloat, CGFloat)])
    /// 四张浪，从后往前，上沿和下沿。和 DateCard 的 BACK / FOOT / MID / LOW 同一份数
    private static let waves: [(top: Edge, foot: Edge)] = [
        (top: (18, [(4.4, 1, 0.9), (1.8, 2, 2)]), foot: (52, [(2.2, 1, 2)])),
        (top: (38, [(1.5, 1, 0)]), foot: (65, [(3.2, 1, 3.6), (1.7, 2, 1)])),
        (top: (25, [(4.4, 1, 3.4), (1.5, 3, 1)]), foot: (57, [(2.2, 1, 4)])),
        (top: (44, [(2.8, 2, 1.2), (1.6, 1, 4)]), foot: (59, [(2.2, 1, 1), (1.5, 2, 3)])),
    ]

    private static func lap(_ i: Int, _ w: CGFloat, _ y0: CGFloat, _ ky: CGFloat) -> Path {
        func y(_ e: Edge, _ u: CGFloat) -> CGFloat {
            var v = e.y
            for s in e.sines { v += s.0 * sin(CGFloat.pi * 2 * s.1 * u + s.2) }
            return y0 + v * ky
        }
        let n = 40, o = waves[i]
        var pts: [CGPoint] = []
        for j in 0...n { let u = CGFloat(j) / CGFloat(n); pts.append(CGPoint(x: -4 + (w + 8) * u, y: y(o.top, u))) }
        for j in stride(from: n, through: 0, by: -1) { let u = CGFloat(j) / CGFloat(n); pts.append(CGPoint(x: -4 + (w + 8) * u, y: y(o.foot, u))) }
        return Pen.poly(pts)
    }

    /// 字、字泡在水里的亮面、四张浪、时段、描边、星期那块、月亮暗面
    static func seaInk(_ s: Skin, _ pink: Bool, _ shadow: Bool) -> [Ink] {
        let v: [UInt32]
        if shadow { v = [0x043a10, 0xb6ff5c, 0x6dff39, 0x27d41c, 0x0b7d16, 0x14a51f, 0xb6ff7a, 0x033a0a, 0x0a0f33, 0x12163f] } else if pink {
            v = s.dark ? [0x38082a, 0xff8cc4, 0xc63a83, 0xa02468, 0x7a1550, 0xb33a7c, 0xffd9ea, 0x2c0718, 0x2a0418, 0x2a0818]
                : [0x6d0d42, 0xffb0d6, 0xff7db8, 0xff4d9d, 0xd9156b, 0xff8cc4, 0xffe9f4, 0x8f0c55, 0x3a0524, 0x3a0a24]
        } else {
            v = s.dark ? [0x06302e, 0x43e39a, 0x1fae8a, 0x0f8a6c, 0x08604f, 0x17907a, 0xa8ffd2, 0x03251f, 0x04231f, 0x0a2a2a]
                : [0x101a68, 0x3fc6ff, 0x4b86ff, 0x1c5cff, 0x0a2cff, 0x2f63ff, 0x3ff0ff, 0x0422c8, 0x0a0f33, 0x12163f]
        }
        return v.map { Ink($0) }
    }

    private static func tideSky(_ p: Pen, _ d: VelvetSnapshot, _ n: Moment, _ square: Bool) {
        let s = p.s, W = p.W, H = p.H, pink = d.skinName == "pink", c = seaInk(s, pink, n.shadow)
        if n.shadow {
            // 影时间：底也是绿的
            p.fade(p.rect(0, 0, W, H), [(Ink(0x1c9a2a), 0), (Ink(0x04260b), 1)], from: .zero, to: CGPoint(x: 0, y: H))
        } else { p.sea(bubbles: false) }
        let y0 = H * 0.26, ky = (H - y0) / 70, wx: CGFloat = square ? 8 : 62, ww = W - wx + 4, w = (0..<4).map { lap($0, W, y0, ky) }
        let word = n.shadow ? "DARKHOUR" : n.dow == 0 || n.dow == 6 ? "WEEKEND" : "WEEKDAY", base = y0 + 43 * ky
        var t = Show(face: "narrow", size: 44 * ky, ink: c[0])
        t.wide = ww / max(1, p.width(word, t))
        p.fill(w[0], c[2].alpha(0.5))
        p.fill(w[1], c[5].alpha(0.42))
        p.show(word, wx, base, t)
        p.fill(w[2], c[3].alpha(0.84))
        p.save()
        p.c.clip(to: w[2])
        t.ink = c[1].alpha(0.5)
        p.show(word, wx, base, t)
        p.restore()
        p.fill(w[3], c[4])

        let tri = n.dow == 0 ? Ink(0xf0412a) : n.dow == 6 ? Ink(pink ? 0xa80e5a : 0x2ea0ee) : c[8], glow = c[7].alpha(0.72), gold = Ink(0xffe31a), date = "\(n.month)/\(n.day)"
        if square {
            let e = p.show(date, 11, 34, Show(face: "blue", size: 29, ink: .white, slant: 0.05), ring: glow, edge: 4) + 5, y = H - 27
            dayTile(p, n, e, 11, 21, tri)
            orb(p, n, 27, y, 14, gold, c[9], 2.2)
            p.show(n.say, 48, y - 1, p.shrink(Show(face: "heavy", size: 13, ink: gold), n.say, W - 58), ring: glow, edge: 4)
            p.show(n.old.isEmpty ? n.slot : n.old, 48, y + 14, Show(face: "heavy", size: n.old.isEmpty ? 11.5 : 9.5, ink: c[6]), ring: glow, edge: 3.4)
        } else {
            let e = p.show(date, 14, 47, Show(face: "blue", size: 43, ink: .white, slant: 0.05), ring: glow, edge: 5) + 7
            dayTile(p, n, e, 14, 29, tri)
            p.show(n.slot, e + 37, 46, Show(face: "heavy", size: 17, ink: c[6]), ring: glow, edge: 5)
            orb(p, n, W - 52, 48, 27, gold, c[9], 3)
            p.show(n.say, W - 52, 96, p.shrink(Show(face: "heavy", size: 14, ink: gold), n.say, 92), .mid, ring: glow, edge: 5)
            if !n.old.isEmpty { p.show(n.old, W - 52, 110, Show(face: "heavy", size: 9.5, ink: .white), .mid, ring: glow, edge: 4) }
        }
    }

    /// 星期：一枚倒三角，里面一个字
    private static func dayTile(_ p: Pen, _ n: Moment, _ x: CGFloat, _ y: CGFloat, _ w: CGFloat, _ ink: Ink) {
        p.fill(p.block(x, y, x + w, y, x + w / 2, y + w * 0.82), ink)
        p.mid(MonthLayout.week[n.dow], x + w / 2, y + w * 0.47, p.label(w * 0.48, .white))
    }

    /// 一圈边、里面是月亮或天气
    private static func orb(_ p: Pen, _ n: Moment, _ cx: CGFloat, _ cy: CGFloat, _ r: CGFloat, _ rim: Ink, _ shade: Ink, _ w: CGFloat) {
        p.fill(Pen.circle(cx, cy, r), shade)
        if let i = n.icon { glyph(p, i, cx, cy, r * 1.44, .white, rim) } else { orbMoon(p, n.phase, cx, cy, r - w * 1.1, rim, shade) }
        p.line(Pen.circle(cx, cy, r), rim, w)
    }

    // ── 黄：胶囊 ────────────────────────────────────────────────────

    private static func capsuleSky(_ p: Pen, _ n: Moment, _ square: Bool) {
        let s = p.s, W = p.W, H = p.H, fill = Ink(0xfbef08), rim = Ink(0xfdf20a), ink = Ink(0x3c3c39), dim = Ink(0x504200).alpha(0.2)
        let week = n.dow == 6 ? Ink(0x0d8a84) : n.dow == 0 ? Ink(0xd8402c) : ink
        // 底：黄，几道同心的深一点的弧，右边一只圆窗露出天
        p.line(Pen.circle(6, H + 6, H * 0.52), s.veil, 17)
        p.line(Pen.circle(6, H + 6, H * 0.78), s.veil, 17)
        window(p, W - (square ? 12 : 74), square ? H - 2 : H * 0.42, square ? 50 : 112)

        // 胶囊从右边伸进来
        let x0: CGFloat = square ? 16 : 120, top: CGFloat = square ? 13 : 16, h: CGFloat = square ? 21 : 26, mid = top + h / 2, cap = Pen.round(x0, top, W + 40, top + h, h / 2)
        p.fade(cap, [(fill, 0), (fill, 0.4), (Ink(0xb9ad0c), 1)], from: CGPoint(x: x0, y: 0), to: CGPoint(x: W, y: 0))
        p.save()
        p.c.clip(to: cap)
        p.fill(p.block(W - 46, top + h, W - 20, top, W + 2, top, W + 2, top + h), dim)
        p.restore()
        let num = Show(face: "ynum", size: square ? 32 : 36, ink: ink), e = p.show("\(n.month)/\(n.day)", x0 + h * 0.62, mid + num.size * 0.35, num, ring: rim, edge: 5) + 4
        let wk = Show(face: "heavy", size: square ? 12 : 14, ink: week), name = MonthLayout.week[n.dow]
        p.show(square ? name : "（\(name)）" + dayNames[n.dow].prefix(3), e + (square ? 3 : 0), mid + wk.size * 0.36, wk, ring: rim, edge: 4.4)

        let dx = square ? 30 : W - 62, dy = square ? H - 29 : 84, dr: CGFloat = square ? 16.5 : 30
        if !square {
            // 四分之一圆托着时段
            let qw: CGFloat = 64, qh: CGFloat = 46, l = dx - dr - qw - 4, t = top + h + 6
            var q = Path()
            q.move(to: CGPoint(x: l, y: t))
            q.addLine(to: CGPoint(x: l + qw, y: t))
            q.addLine(to: CGPoint(x: l + qw, y: t + qh))
            q.addCurve(to: CGPoint(x: l, y: t), control1: CGPoint(x: l + qw * 0.45, y: t + qh), control2: CGPoint(x: l, y: t + qh * 0.55))
            q.closeSubpath()
            p.fill(q, fill)
            p.save()
            p.c.clip(to: q)
            p.fill(p.block(l + qw * 0.5, t + qh, l + qw, t + qh * 0.2, l + qw, t + qh), dim)
            p.restore()
            let sl = Show(face: "heavy", size: n.slot.count > 2 ? 19 : 26, ink: ink)
            p.show(n.slot, l + qw - 2, t + qh * 0.5 + sl.size * 0.36, sl, .right, ring: rim, edge: 5)
        }
        // 圆盘：沿对角线分两种深浅
        let all = Pen.circle(dx, dy, dr), half = p.block(dx + dr, dy - dr, dx + dr, dy + dr, dx - dr, dy + dr)
        p.fill(all, Ink(0x42423f))
        p.save()
        p.c.clip(to: all)
        p.fill(half, Ink(0x33332f))
        if let i = n.icon { glyph(p, i, dx, dy, dr * 1.42, Ink(0xe9e9e4), Ink(0xff9d0a)) } else {
            orbMoon(p, n.phase, dx, dy, dr * 0.62, Ink(0xffe600), Ink(0x6b6a62))
            p.fill(half, Ink.black.alpha(0.22))
        }
        p.restore()
        p.line(all, fill, square ? 3 : 5)
        // 说明：一枚四角星，一行字
        let q = Show(face: "heavy", size: 13, ink: ink)
        if square {
            p.show(n.say, 54, dy - 1, p.shrink(q, n.say, W - 64), ring: rim, edge: 4)
            p.show(n.old.isEmpty ? n.slot : n.old, 54, dy + 14, Show(face: "heavy", size: n.old.isEmpty ? 12 : 9.5, ink: ink), ring: rim, edge: 4)
        } else {
            let x = p.show(n.say, W - 22, H - 17, p.shrink(q, n.say, 120), .right, ring: rim, edge: 4.6) - 15
            p.fill(Pen.circle(x, H - 21.5, 8.2), rim)
            p.fill(Pen.star(x, H - 21.5, 6.4, 4, 0.34, 0), ink)
            if !n.old.isEmpty { p.show(n.old, W - 22, H - 4.5, Show(face: "heavy", size: 9, ink: ink), .right, ring: rim, edge: 3.6) }
        }
    }

    /// 圆窗里的天：白天有云，夜里有星
    static func window(_ p: Pen, _ cx: CGFloat, _ cy: CGFloat, _ r: CGFloat) {
        let s = p.s, q = Pen.circle(cx, cy, r)
        p.save()
        p.c.clip(to: q)
        p.fade(q, [(s.sky, 0), (s.haze, 1)], from: CGPoint(x: 0, y: cy - r), to: CGPoint(x: 0, y: cy + r * 0.8))
        if s.dark {
            for i in 0..<18 { p.fill(Pen.circle(cx - r + Pen.jit(5, i) * r * 2, cy - r + Pen.jit(6, i) * r * 2, 0.5 + Pen.jit(7, i) * 0.9), .white) }
        } else {
            p.cloud(cx + r * 0.30, cy + r * 0.62, r * 0.52)
            p.cloud(cx - r * 0.50, cy + r * 0.22, r * 0.26)
        }
        p.restore()
    }

    // ── 红：叠着贴的剪字 ────────────────────────────────────────────

    private static func clipSky(_ p: Pen, _ n: Moment, _ square: Bool, _ tx: CGFloat, _ base: CGFloat, _ th: CGFloat) {
        let W = p.W, H = p.H, red = Ink(0xc00008)
        // 底：几块红的、灰的碎片，左上角网点
        if !square {
            p.fill(p.block(W * 0.50, -2, W * 0.78, -2, W * 0.62, H + 2, W * 0.36, H + 2), red)
            p.fill(p.block(W * 0.88, -2, W + 2, -2, W + 2, H * 0.62), Ink(0x6f6b66))
        }
        p.burst(square ? W * 0.62 : W * 0.20, square ? H * 0.36 : H * 0.50, square ? 0.72 : 0.92, square ? 1 : 1.15)
        for i in 0..<7 { for j in 0..<(7 - i) { p.fill(Pen.circle(5 + CGFloat(i) * 6.4, 5 + CGFloat(j) * 6.4, 1.5), Ink(0, 0, 0, 0.35)) } }
        // 时间后面垫一条黑的，白边：不管背后是什么都读得清
        let end = tx + th * (square ? 2.72 : 2.66)
        p.save()
        p.turn(-5, tx, base)
        p.fill(p.block(-20, base - th * 0.94, end + 5, base - th * 0.98, end, base + th * 0.24, -20, base + th * 0.28), .white)
        p.fill(p.block(-20, base - th * 0.86, end + 1, base - th * 0.90, end - 3, base + th * 0.16, -20, base + th * 0.20), .black)
        p.restore()

        // 白纸：月亮或天气
        let px = W - (square ? 58 : 92), py: CGFloat = square ? 2 : 4, pw: CGFloat = square ? 60 : 94, ph: CGFloat = square ? 38 : 56
        p.fill(p.block(px, py + ph * 0.24, px + pw * 0.92, py, px + pw, py + ph * 0.72, px + pw * 0.10, py + ph), .white)
        let ox = px + pw * 0.66, oy = py + ph * 0.48, or = ph * 0.34
        if let i = n.icon { glyph(p, i, ox, oy, or * 2.3, .black, red) } else {
            orbMoon(p, n.phase, ox, oy, or, .white, .black)
            p.line(Pen.circle(ox, oy, or), .black, or * 0.18)
        }

        let k: CGFloat = square ? 0.72 : 0.98, x = square ? 12 : W - 179, y = square ? 0 : (H - 136) / 2 - 3
        p.save()
        p.c.translateBy(x: x, y: y)
        p.c.scaleBy(x: k, y: k)
        p.turn(-13, 72, 82)
        for i in 0..<4 { pasted(p, n, i) }
        p.restore()

        // 时段：斜贴的一条白纸；天上是什么：黑底白字
        if square {
            slip(p, n.slot, 13, W - 32, H * 0.415, -12, .white, .black)
            slip(p, n.say, 10, W - 33, H * 0.555, -7, .black, .white)
        } else {
            slip(p, n.slot, 19, x + 34, y + 117, -17, .white, .black)
            slip(p, n.say + (n.old.isEmpty ? "" : " · " + n.old.replacingOccurrences(of: " 的天气", with: "")), 12, W - 50, H - 24, -8, .black, .white)
        }
    }

    /// 一条纸，几个字。cx, cy = 正中；长的往左收，别出边
    private static func slip(_ p: Pen, _ t: String, _ size: CGFloat, _ cx0: CGFloat, _ cy: CGFloat, _ turn: Double, _ paper: Ink, _ ink: Ink) {
        let q = p.label(size, ink), w = p.width(t, q) / 2 + size * 0.5, h = size * 0.72, cx = min(cx0, p.W - 7 - w)
        p.save()
        p.turn(turn, cx, cy)
        p.fill(p.block(cx - w, cy - h * 0.88, cx + w, cy - h, cx + w * 0.97, cy + h, cx - w * 0.95, cy + h * 0.9), paper)
        p.mid(t, cx, cy + size * 0.36, q)
        p.restore()
    }

    /// 同一组字印四遍：最外一圈白、一圈黑、星期那圈白（周六青、周日红）、字面。相邻的描边连成一整块，不会互相咬掉
    private static func pasted(_ p: Pen, _ n: Moment, _ pass: Int) {
        let lip = n.dow == 6 ? Ink(0x12e6f5) : n.dow == 0 ? Ink(0xff2a2a) : Ink.white, c: Ink = pass == 0 || pass == 2 ? .white : .black
        let big: CGFloat = pass == 0 ? 17 : pass == 1 ? 10 : 0, small: CGFloat = pass == 0 ? 14 : pass == 1 ? 9 : pass == 2 ? 4.5 : 0
        if pass < 3 {
            p.show(String(n.month), 8, 59, Show(face: "yellow", size: 38, ink: c, slant: 0.25), ring: big > 0 ? c : nil, edge: big)
            p.show(String(n.day), 50, 65, Show(face: "red", size: 63, ink: c, wide: 0.9, gap: -0.035), ring: big > 0 ? c : nil, edge: big)
            let o: CGFloat = pass == 0 ? 7 : pass == 1 ? 3.5 : 0
            p.save()
            p.turn(-16, 29, 65)
            p.fill(p.rect(6 - o, 63 - o, 52 + o, 67.5 + o), c)
            p.restore()
        }
        let en = dayNames[n.dow].map { String($0) }, faces = ["slab", "red", "yellow", "red", "slab"], ink = pass == 2 ? lip : c
        let fs = min(20, 126 / (CGFloat(en.count) * 0.7 + 1.15))
        var x: CGFloat = 47
        for i in 0...en.count {
            let cj = i == en.count, t = cj ? MonthLayout.week[n.dow] : i % 3 == 1 ? en[i].lowercased() : en[i]
            let q = cj ? Show(face: "heavy", size: fs * 0.95, ink: ink) : Show(face: faces[i % 5], size: fs * (0.94 + Pen.jit(61, i) * 0.16), ink: ink, wide: 0.86), w = p.width(t, q)
            if cj { x += fs * 0.18 }
            p.save()
            p.turn(cj ? 7 : Double(Pen.jit(62, i) - 0.5) * 12, x + w / 2, 79)
            p.show(t, x, 84 + (Pen.jit(63, i) - 0.5) * 2, q, ring: small > 0 ? ink : nil, edge: small)
            p.restore()
            x += w + 0.4
        }
    }

    // ── 自定义：圆角卡 ──────────────────────────────────────────────

    private static func cardSky(_ p: Pen, _ n: Moment, _ square: Bool) {
        let s = p.s, W = p.W, H = p.H, wk = "星期" + MonthLayout.week[n.dow], date = "\(n.month) 月 \(n.day) 日"
        if !s.mono { p.rings() }
        if square {
            p.left(date, 13, 27, p.label(14.5, s.ink))
            p.left(wk + " · " + n.slot, 13, 43, p.label(11, s.soft))
            plainOrb(p, n, 28, H - 27, 15)
            p.show(n.say, 50, H - (n.old.isEmpty ? 22.5 : 28), p.shrink(Show(face: "heavy", size: 12.5, ink: s.ink), n.say, W - 60))
            if !n.old.isEmpty { p.left(n.old, 50, H - 14, p.label(9.5, s.soft)) }
        } else {
            let e = p.left(date, 16, 36, p.label(18, s.ink)), f = p.label(13, s.mono ? s.ink : s.onAccent)
            p.left(wk, e + 8, 36, p.label(14, s.soft))
            p.fill(Pen.round(16, H - 34, 16 + p.width(n.slot, f) + 18, H - 13, 11), s.mono ? Ink.white.alpha(0.26) : s.accent)
            p.left(n.slot, 25, H - 19, f)
            plainOrb(p, n, W - 62, H * 0.5 - 12, 34)
            p.show(n.say, W - 62, H * 0.5 + 42, p.shrink(Show(face: "heavy", size: 14, ink: s.ink), n.say, 110), .mid)
            if !n.old.isEmpty { p.mid(n.old, W - 62, H * 0.5 + 57, p.label(10, s.soft)) }
        }
    }

    /// 月亮上的坑：x、y、半径，按半径 21 的月亮量的
    private static let pits: [(CGFloat, CGFloat, CGFloat)] = [(-9, -8, 5.2), (8.5, -11, 3), (11, 5.5, 5.6), (-4, 10.5, 3.6), (-14.5, 5, 2.2)]

    static func plainOrb(_ p: Pen, _ n: Moment, _ cx: CGFloat, _ cy: CGFloat, _ r: CGFloat) {
        let s = p.s
        let tint = s.mono ? Ink.white.alpha(0.14) : s.bg.mix(s.accent, s.dark ? 0.24 : 0.13), gold = s.mono ? Ink.white : Ink(s.dark ? 0xffe9a8 : 0xf8d778)
        p.fill(Pen.circle(cx, cy, r), tint)
        if let i = n.icon {
            glyph(p, i, cx, cy, r * 1.42, s.mono ? Ink.white.alpha(0.62) : s.dark ? s.ink : s.accent.mix(.black, 0.12), gold)
            return
        }
        // 月亮有坑，不然满月像太阳
        let m = r * 0.66, u = m / 21
        orbMoon(p, n.phase, cx, cy, m, gold, s.mono ? Ink.white.alpha(0.22) : tint.mix(s.ink, s.dark ? 0.22 : 0.18))
        if s.mono { return }
        for o in pits { p.fill(Pen.circle(cx + o.0 * u, cy + o.1 * u, o.2 * u), Ink.black.alpha(0.11)) }
        p.line(Pen.circle(cx, cy, m), s.ink.alpha(0.16), max(0.8, m * 0.05))
    }
}
