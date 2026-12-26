import SwiftUI

/// 斜体字的斜度（蓝粉的数字），容器的斜切用等价的水平位移
let kSkew: CGFloat = -0.20

/// 一种写法：多大、什么颜色、多粗、衬线不衬线、斜不斜
struct Hand {
    var size: CGFloat
    var ink: Ink
    var weight: Font.Weight = .bold
    var serif = false
    var slant = false

    var font: Font { .system(size: size, weight: weight, design: serif ? .serif : .default) }
}

/// 画小组件的那支笔（第 38 批 hh）：画布、皮肤都在手上，几块组件只管排版，长相都从这里出。
/// 逐一对位安卓的 VelvetPen.java——形状的顶点、字号、那条「歪一点」的式子都是同一套数。
///
/// 【坐标】一律用「格子」：中号的基准是 340 × 160 格、小号是 155 × 155（见 Face.unit）。画布先缩放好，
/// 所以版面里的数字和字号都是格子数。
///
/// 【圆角】iOS 由系统裁圆角，这里只管铺满。
///
/// GraphicsContext 是值类型：留一份副本、改副本的状态（裁切、旋转），都画在同一块画布上——save / restore 就靠它。
final class Pen {
    var c: GraphicsContext
    let s: Skin
    /// 这块组件有多少格宽、多少格高
    let W: CGFloat, H: CGFloat
    private var kept: [GraphicsContext] = []

    /// bare = 不铺底：叠在别的画布上面用
    init(_ ctx: GraphicsContext, _ s: Skin, unit: CGFloat, _ w: CGFloat, _ h: CGFloat, bare: Bool = false) {
        self.s = s
        W = w / unit
        H = h / unit
        c = ctx
        c.scaleBy(x: unit, y: unit)
        if !s.mono, !bare { fill(Path(CGRect(x: 0, y: 0, width: W, height: H)), s.bg) }
    }

    /// 「色调」模式的反色：把 draw 里画的东西从画面里挖掉，露出后面的染色板
    func cut(_ draw: () -> Void) {
        save()
        c.blendMode = .destinationOut
        draw()
        restore()
    }

    func save() { kept.append(c) }
    func restore() { if let last = kept.popLast() { c = last } }

    func fill(_ p: Path, _ i: Ink) { c.fill(p, with: .color(i.color)) }

    func line(_ p: Path, _ i: Ink, _ w: CGFloat, join: CGLineJoin = .round) {
        c.stroke(p, with: .color(i.color), style: StrokeStyle(lineWidth: w, lineCap: .round, lineJoin: join))
    }

    /// 绕一点转
    func turn(_ degrees: Double, _ x: CGFloat, _ y: CGFloat) {
        c.translateBy(x: x, y: y)
        c.rotate(by: .degrees(degrees))
        c.translateBy(x: -x, y: -y)
    }

    // ── 字 ──────────────────────────────────────────────────────────

    /// 数字：蓝粉是斜的，黄的用衬线
    func num(_ size: CGFloat, _ ink: Ink) -> Hand {
        Hand(size: size, ink: ink, weight: .black, serif: s.kind == .p4, slant: s.kind == .p3)
    }
    /// 固定的说明字：重的一档（标题、读数旁边的单位）
    func label(_ size: CGFloat, _ ink: Ink) -> Hand { Hand(size: size, ink: ink, weight: .heavy) }
    /// 固定的说明字：轻一档（注脚）
    func note(_ size: CGFloat, _ ink: Ink) -> Hand { Hand(size: size, ink: ink, weight: .semibold) }
    /// 用户自己写的字（任务、宣告卡、伙伴昵称、牌名）
    func user(_ size: CGFloat, _ ink: Ink) -> Hand { Hand(size: size, ink: ink, weight: .semibold) }

    private func resolve(_ t: String, _ f: Hand) -> GraphicsContext.ResolvedText {
        c.resolve(Text(t).font(f.font).foregroundColor(f.ink.color))
    }

    private static let endless = CGSize(width: CGFloat.greatestFiniteMagnitude, height: CGFloat.greatestFiniteMagnitude)

    func width(_ t: String, _ f: Hand) -> CGFloat { t.isEmpty ? 0 : resolve(t, f).measure(in: Pen.endless).width }

    /// align：0 从 x 开始写，0.5 居中，1 写到 x 为止。base 是真正的基线
    @discardableResult
    private func put(_ t: String, _ x: CGFloat, _ base: CGFloat, _ f: Hand, _ align: CGFloat) -> CGFloat {
        guard !t.isEmpty else { return 0 }
        let r = resolve(t, f), m = r.measure(in: Pen.endless)
        let at = CGPoint(x: x - m.width * align, y: base - r.firstBaseline(in: m))
        if f.slant {
            // 中文字体没有真斜体：以基线为轴剪切，斜度和容器对得上
            var k = c
            k.translateBy(x: 0, y: base)
            k.concatenate(CGAffineTransform(a: 1, b: 0, c: kSkew, d: 1, tx: 0, ty: 0))
            k.translateBy(x: 0, y: -base)
            k.draw(r, at: at, anchor: .topLeading)
        } else {
            c.draw(r, at: at, anchor: .topLeading)
        }
        return m.width
    }

    /// 从 x 开始写，返回写完停在哪儿
    @discardableResult
    func left(_ t: String, _ x: CGFloat, _ base: CGFloat, _ f: Hand) -> CGFloat { x + put(t, x, base, f, 0) }

    /// 写到 x 为止，返回从哪儿开始的
    @discardableResult
    func right(_ t: String, _ x: CGFloat, _ base: CGFloat, _ f: Hand) -> CGFloat { x - put(t, x, base, f, 1) }

    func mid(_ t: String, _ cx: CGFloat, _ base: CGFloat, _ f: Hand) { put(t, cx, base, f, 0.5) }

    /// 截到放得下为止，超出加省略号（Character 是整个字，不会把 emoji 劈成两半）
    func fit(_ t: String?, _ f: Hand, _ maxW: CGFloat) -> String {
        guard let t = t, !t.isEmpty else { return "" }
        if width(t, f) <= maxW { return t }
        var n = t.count - 1
        while n > 0 {
            let v = String(t.prefix(n)) + "…"
            if width(v, f) <= maxW { return v }
            n -= 1
        }
        return ""
    }

    /// 一组从长到短的说法里挑第一句放得下的
    func pick(_ f: Hand, _ maxW: CGFloat, _ options: String...) -> String {
        for o in options where width(o, f) <= maxW { return o }
        return fit(options.last, f, maxW)
    }

    /// 最多两行：第一行放满，余下的进第二行
    func two(_ t: String, _ f: Hand, _ maxW: CGFloat) -> (String, String?) {
        if t.isEmpty { return ("", nil) }
        if width(t, f) <= maxW { return (t, nil) }
        let a = Array(t)
        var n = a.count
        while n > 0, width(String(a[0..<n]), f) > maxW { n -= 1 }
        if n == 0 { return (fit(t, f, maxW), nil) }
        // 断在英文单词 / 数字中间的，退到前面的空格
        if n < a.count, a[n].isASCII, a[n] != " ", a[n - 1].isASCII {
            if let sp = a[0..<n].lastIndex(of: " "), sp > n / 2 { n = sp }
        }
        // 第二行只剩一两个字太孤单：从第一行匀到三个字
        let tail = a.count - n
        if tail > 0, tail < 3, n > 5, !a[n].isASCII { n -= 3 - tail }
        let rest = String(a[n...]).trimmingCharacters(in: .whitespaces)
        return (String(a[0..<n]).trimmingCharacters(in: .whitespaces), rest.isEmpty ? nil : fit(rest, f, maxW))
    }

    // ── 形状 ────────────────────────────────────────────────────────

    static func poly(_ pts: [CGPoint]) -> Path {
        var p = Path()
        p.addLines(pts)
        p.closeSubpath()
        return p
    }

    /// 平行四边形
    static func slab(_ l: CGFloat, _ t: CGFloat, _ r: CGFloat, _ b: CGFloat, _ cut: CGFloat) -> Path {
        poly([CGPoint(x: l + cut, y: t), CGPoint(x: r, y: t), CGPoint(x: r - cut, y: b), CGPoint(x: l, y: b)])
    }

    static func round(_ l: CGFloat, _ t: CGFloat, _ r: CGFloat, _ b: CGFloat, _ rad: CGFloat) -> Path {
        Path(roundedRect: CGRect(x: l, y: t, width: r - l, height: b - t), cornerRadius: min(rad, min(r - l, b - t) / 2))
    }

    static func circle(_ cx: CGFloat, _ cy: CGFloat, _ r: CGFloat) -> Path {
        Path(ellipseIn: CGRect(x: cx - r, y: cy - r, width: r * 2, height: r * 2))
    }

    /// 剪出来的四边形：四个角各自歪一点。同一个种子永远歪成同一个样子（安卓用同一条式子）
    static func rough(_ l: CGFloat, _ t: CGFloat, _ r: CGFloat, _ b: CGFloat, _ jag: CGFloat, _ seed: Int) -> Path {
        func j(_ i: Int) -> CGFloat { jit(seed, i) * jag }
        return poly([CGPoint(x: l + j(0), y: t + j(1)), CGPoint(x: r - j(2), y: t + j(3)),
                     CGPoint(x: r - j(4), y: b - j(5)), CGPoint(x: l + j(6), y: b - j(7))])
    }

    /// 0–1 的定数「随机」
    static func jit(_ seed: Int, _ i: Int) -> CGFloat {
        let v = sin(Double(seed) * 12.9898 + Double(i) * 78.233 + 1.7) * 43758.5453
        return CGFloat(v - v.rounded(.down))
    }

    static func star(_ cx: CGFloat, _ cy: CGFloat, _ r: CGFloat, _ n: Int, _ inner: CGFloat, _ rot: Double) -> Path {
        poly((0..<(n * 2)).map { i in
            let a = Double.pi * Double(i) / Double(n) - Double.pi / 2 + rot
            let q = i % 2 == 0 ? r : r * inner
            return CGPoint(x: cx + CGFloat(cos(a)) * q, y: cy + CGFloat(sin(a)) * q)
        })
    }

    /// 四角星（黄）
    static func spark(_ cx: CGFloat, _ cy: CGFloat, _ r: CGFloat) -> Path { star(cx, cy, r, 4, 0.36, 0) }
    /// 五角星（红）
    static func penta(_ cx: CGFloat, _ cy: CGFloat, _ r: CGFloat) -> Path { star(cx, cy, r, 5, 0.45, 0.16) }

    /// 小块（日历格、热力格、签）：每套皮肤自己的形状
    static func plate(_ kind: Skin.Kind, _ l: CGFloat, _ t: CGFloat, _ r: CGFloat, _ b: CGFloat, _ seed: Int) -> Path {
        let m = min(r - l, b - t)
        switch kind {
        case .p3: return slab(l, t, r, b, min((r - l) * 0.13, m * 0.24))
        case .p5: return rough(l, t, r, b, m * 0.13, seed)
        case .p4: return round(l, t, r, b, m * 0.42)
        case .plain: return round(l, t, r, b, m * 0.28)
        }
    }

    func plate(_ l: CGFloat, _ t: CGFloat, _ r: CGFloat, _ b: CGFloat, _ seed: Int) -> Path {
        Pen.plate(s.kind, l, t, r, b, seed)
    }

    // ── 底和装饰 ────────────────────────────────────────────────────

    /// 铺底：每套皮肤自己的场景（见文件末尾「场景」）。split = 左边那一栏到哪儿为止（红的大星垫在那一栏后面）；
    /// veilH = 抬头到哪儿为止（黄的天收在这条线附近）；ghost = 蓝粉底上那个浅浅的英文词。
    /// 「色调」模式一样都不画：底交给系统的染色板，画了只是一层白雾
    func backdrop(_ split: CGFloat, _ veilH: CGFloat, ghost: String? = nil, _ gx: CGFloat = 0, _ gBase: CGFloat = 0, _ gSize: CGFloat = 0) {
        if s.mono { return }
        switch s.kind {
        case .p3:
            sea()
            if let g = ghost, gSize > 0 {
                var f = label(gSize, s.foam.alpha(0.17))
                f.weight = .black
                f.slant = true
                left(g, gx, gBase, f)
            }
        case .p4:
            line(Pen.circle(8, H + 4, 78), s.veil, 17)
            line(Pen.circle(8, H + 4, 112), s.veil, 10)
            sky(max(split + 8, W * (W < 200 ? 0.44 : 0.60)), max(veilH + 26, 74))
        case .p5:
            burst(split * 0.42, H * 0.36, 0.95, split / 116)
            // 左上角往外散的网点
            for i in 0..<7 { for j in 0..<(7 - i) { fill(Pen.circle(5 + CGFloat(i) * 6.4, 5 + CGFloat(j) * 6.4, 1.5), Ink(0, 0, 0, 0.35)) } }
        case .plain:
            fill(Pen.circle(-6, -10, 96), s.veil)
            line(Pen.circle(-6, -10, 104), s.accent.alpha(0.30), 3)
            line(Pen.circle(-6, -10, 116), s.accent.alpha(0.14), 6)
        }
    }

    /// 放内容的那张纸
    func sheet(_ l: CGFloat, _ t: CGFloat, _ r: CGFloat, _ b: CGFloat) {
        switch s.kind {
        case .p3:
            let p = Pen.slab(l, t, r, b, 9)
            fill(p, s.sheet)
            if s.mono { return }
            // 板底一道色边（和 App 里的白面板同一个做法）
            save()
            c.clip(to: p)
            fill(Path(CGRect(x: l, y: b - 2.6, width: r - l, height: 2.6)), s.sheetLine)
            restore()
        case .p5:
            if !s.mono {
                fill(Pen.rough(l - 3, t - 2, r + 4, b + 4, 6, 9), s.sheetLine)
                fill(Pen.rough(l - 1, t, r + 2, b + 2, 5, 7), .black)
            }
            fill(Pen.rough(l, t - 1, r + 2, b + 2, 5, 5), s.sheet)
        case .p4: fill(Pen.round(l, t, r, b, 15), s.sheet)
        case .plain: fill(Pen.round(l, t, r, b, 13), s.sheet)
        }
    }

    // ── 零件 ────────────────────────────────────────────────────────

    /// 进度条。onBg = 直接画在底上（空槽换一档颜色）
    func bar(_ x: CGFloat, _ y: CGFloat, _ w: CGFloat, _ h: CGFloat, _ percent: Double, onBg: Bool = false) {
        let q = CGFloat(max(0, min(100, percent)) / 100), slot = onBg ? s.trackBg : s.track
        // 黄底上橙条不够显眼，用墨色；红碎片上红条、水里的蓝条看不见，用底上那种浅色
        let on = onBg && s.kind == .p4 && !s.dark ? s.ink : onBg && (s.kind == .p5 || s.kind == .p3) ? s.onBg : s.accent
        let cut = h * 0.62
        let all: Path
        switch s.kind {
        case .p5: all = Pen.rough(x, y, x + w, y + h, min(1.6, h * 0.25), 21)
        case .p3: all = Pen.slab(x, y, x + w, y + h, cut)
        default: all = Pen.round(x, y, x + w, y + h, h / 2)
        }
        fill(all, slot)
        guard q > 0 else { return }
        if s.kind == .p4 || s.kind == .plain {
            fill(Pen.round(x, y, x + max(h * 1.3, w * q), y + h, h / 2), on)
            return
        }
        save()
        c.clip(to: all)
        if s.kind == .p3 { fill(Pen.slab(x, y, x + max(h * 1.3, w * q), y + h, cut), on) } else {
            let e = x + max(h, w * q)
            fill(Pen.poly([CGPoint(x: x, y: y), CGPoint(x: e + h * 0.35, y: y), CGPoint(x: e - h * 0.35, y: y + h), CGPoint(x: x, y: y + h)]), on)
        }
        restore()
    }

    /// 一块地方放热力图怎么分格（几行、几列）：先保证放得下四周，格子尽量方；实在矮就只放两周
    static func heatShape(_ w: CGFloat, _ h: CGFloat) -> (Int, Int) {
        let a = min(w / 14, h / 2), b = min(w / 7, h / 4)
        if max(a, b) < 8.5 { return h >= 20 && w / 7 > h ? (1, 14) : (2, 7) }
        return a >= b ? (2, 14) : (4, 7)
    }

    /// 记录热力：rows × cols 格，最后一格是今天（描一圈）。v 是从旧到新的条数
    func heat(_ v: [Int], _ l: CGFloat, _ t: CGFloat, _ r: CGFloat, _ b: CGFloat, _ rows: Int, _ cols: Int, onBg: Bool = false) {
        let n = rows * cols
        let cw = (r - l) / CGFloat(cols), ch = (b - t) / CGFloat(rows), g = min(cw, ch) * 0.09
        // 红格子压在红碎片上看不见：先垫一块黑的（底本来就是黑，只有碎片那一截看得出来）
        if onBg, s.kind == .p5, !s.mono { fill(Pen.rough(l - 4, t - 3.5, r + 4, b + 4, 2.5, 51), s.bg) }
        for i in 0..<n {
            let at = v.count - n + i, count = at >= 0 ? v[at] : 0
            let x = l + CGFloat(i % cols) * cw, y = t + CGFloat(i / cols) * ch
            let p = plate(x + g, y + g, x + cw - g, y + ch - g, i + 3)
            fill(p, s.shade(count, onBg: onBg))
            if i == n - 1 { line(p, onBg ? s.onBg : s.ink, 1.7) }
        }
    }

    /// 一条任务前面的小记号；重要的换成星
    func bullet(_ cx: CGFloat, _ cy: CGFloat, _ r: CGFloat, _ important: Bool) {
        let dim = Ink.white.alpha(0.55)
        switch s.kind {
        case .p3:
            if important {
                fill(Pen.poly([CGPoint(x: cx - r * 0.95, y: cy + r * 0.85), CGPoint(x: cx + r * 0.35, y: cy - r), CGPoint(x: cx + r * 1.05, y: cy + r * 0.85)]), s.due)
            } else {
                fill(Pen.slab(cx - r, cy - r * 0.72, cx + r, cy + r * 0.72, r * 0.62), s.mono ? dim : s.accent)
            }
        case .p4:
            if important { fill(Pen.spark(cx, cy, r * 1.42), s.due) } else { fill(Pen.circle(cx, cy, r * 0.66), s.mono ? dim : s.dark ? s.soft : s.accent) }
        case .p5:
            if important { fill(Pen.penta(cx, cy, r * 1.3), s.star) } else {
                fill(Pen.rough(cx - r * 0.78, cy - r * 0.78, cx + r * 0.78, cy + r * 0.78, r * 0.5, 3), s.mono ? dim : s.ink)
            }
        case .plain:
            if important { fill(Pen.penta(cx, cy, r * 1.25), s.star) } else { fill(Pen.circle(cx, cy, r * 0.6), s.mono ? dim : s.accent) }
        }
    }

    /// 桌面上能点的勾选框（第 38 批 jj）：样子和 App 首页那一排同一套——蓝粉斜框、黄 / 自定义圆圈、红方框。
    /// 计次的里面是个「＋」，从底下往上按进度填；勾完填满、打勾。
    func tick(_ cx: CGFloat, _ cy: CGFloat, done: Bool, count: Bool, _ part: CGFloat) {
        let r: CGFloat = 8.2, box: Path, rim: Ink, full: Ink, mark: Ink, wide: CGFloat = s.kind == .p5 ? 2.5 : 2
        switch s.kind {
        case .p3: box = Pen.slab(cx - r, cy - r, cx + r, cy + r, 4); rim = s.accent; full = s.accent; mark = s.onAccent
        case .p4: box = Pen.circle(cx, cy, r); rim = s.mono ? .white : s.dark ? s.soft : s.ink; full = s.mono ? .white : Ink(0x55c34f); mark = .white
        case .p5: box = Pen.rough(cx - r, cy - r, cx + r, cy + r, 1.8, 33); rim = s.ink; full = s.accent; mark = s.onAccent
        case .plain: box = Pen.circle(cx, cy, r); rim = s.accent; full = s.accent; mark = s.onAccent
        }
        if done {
            fill(box, full)
            line(box, full, wide)
            var v = Path()
            v.move(to: CGPoint(x: cx - 3.9, y: cy + 0.3))
            v.addLine(to: CGPoint(x: cx - 1.1, y: cy + 3.1))
            v.addLine(to: CGPoint(x: cx + 4.2, y: cy - 3.2))
            if s.mono { cut { line(v, .white, 2.4) } } else { line(v, mark, 2.4) }
            return
        }
        if count, part > 0 {
            save()
            c.clip(to: box)
            let top = cy + r - 2 * r * min(1, part)
            fill(Path(CGRect(x: cx - r, y: top, width: r * 2, height: cy + r - top)), s.mono ? Ink.white.alpha(0.34) : s.sheet.mix(full, 0.34))
            restore()
        }
        line(box, rim, wide)
        if count {
            var v = Path()
            v.move(to: CGPoint(x: cx - 3.4, y: cy))
            v.addLine(to: CGPoint(x: cx + 3.4, y: cy))
            v.move(to: CGPoint(x: cx, y: cy - 3.4))
            v.addLine(to: CGPoint(x: cx, y: cy + 3.4))
            line(v, rim, 2)
        }
    }

    /// 早就做完的那种勾：不填满，只有淡淡的一块加一个勾，别抢没做完的
    func ticked(_ cx: CGFloat, _ cy: CGFloat) {
        let r: CGFloat = 7.4
        let box = s.kind == .p3 ? Pen.slab(cx - r, cy - r, cx + r, cy + r, 3.6)
            : s.kind == .p5 ? Pen.rough(cx - r, cy - r, cx + r, cy + r, 1.6, 33) : Pen.circle(cx, cy, r)
        fill(box, s.track)
        var v = Path()
        v.move(to: CGPoint(x: cx - 3.5, y: cy + 0.3))
        v.addLine(to: CGPoint(x: cx - 1, y: cy + 2.8))
        v.addLine(to: CGPoint(x: cx + 3.8, y: cy - 2.9))
        line(v, s.mono ? s.soft : s.kind == .p4 && !s.dark ? Ink(0x3f9a3a) : s.accentInk, 2.1)
    }

    /// 截止日记号，画在文字前面当图例（格子上的那枚见 Face.dueCorner）
    func dueMark(_ cx: CGFloat, _ cy: CGFloat, _ r: CGFloat, onBg: Bool) {
        switch s.kind {
        case .p3: fill(Pen.poly([CGPoint(x: cx - r * 0.8, y: cy - r * 0.7), CGPoint(x: cx + r * 0.9, y: cy - r * 0.7), CGPoint(x: cx + r * 0.55, y: cy + r * 0.75)]), s.due)
        case .p4: fill(Pen.spark(cx, cy, r * 1.15), s.due)
        case .p5: fill(Pen.penta(cx, cy, r * 1.15), onBg ? s.onBg : s.due)
        case .plain: fill(Pen.circle(cx, cy, r * 0.6), s.due)
        }
    }

    private func chipHand(_ size: CGFloat, _ ink: Ink) -> Hand {
        var f = label(size, ink)
        f.serif = s.kind == .p4
        f.slant = s.kind == .p3
        return f
    }

    private var chipPad: CGFloat { s.kind == .p3 ? 0.72 : 0.62 }

    func chipWidth(_ t: String, _ size: CGFloat) -> CGFloat { width(t, chipHand(size, .clear)) + size * chipPad * 2 }

    /// 签：一小块底 + 几个字。over = 压在别的东西上（色调模式里先把底下挖空，不然牌框的线会透出来）。返回右边缘
    @discardableResult
    func chip(_ t: String, _ x: CGFloat, _ cy: CGFloat, _ size: CGFloat, _ base: Ink, _ ink: Ink, _ seed: Int, over: Bool = false) -> CGFloat {
        let f = chipHand(size, s.mono ? .white : ink), h = size * 1.72, w = chipWidth(t, size)
        let p: Path
        switch s.kind {
        case .p3: p = Pen.slab(x, cy - h / 2, x + w, cy + h / 2, h * 0.26)
        case .p5: p = Pen.rough(x, cy - h / 2, x + w, cy + h / 2, h * 0.14, seed)
        default: p = Pen.round(x, cy - h / 2, x + w, cy + h / 2, h / 2)
        }
        if s.mono, over { cut { fill(p, .white) } }
        fill(p, s.mono ? Ink.white.alpha(0.28) : base)
        left(t, x + size * chipPad, cy + size * 0.36, f)
        return x + w
    }

    /// 今日运势的签。蓝粉和自定义用运势自己的颜色（大吉是金的），黄红用皮肤自己的
    @discardableResult
    func fortune(_ d: VelvetSnapshot, _ right: CGFloat, _ cy: CGFloat, _ size: CGFloat) -> CGFloat {
        guard let t = d.fortuneLabel, !t.isEmpty else { return right }
        let x = right - chipWidth(t, size)
        let base: Ink, ink: Ink
        switch s.kind {
        case .p4: base = s.dark ? s.accent : s.ink; ink = s.dark ? s.onAccent : s.bg
        case .p5: base = s.onAccent; ink = s.accent
        default: base = d.fortuneAccent; ink = Ink.white.contrast(base) >= 2.1 ? .white : Ink(0x1a1206)
        }
        chip(t, x, cy, size, base, ink, 13, over: true)
        return x
    }

    /// 月相：暗面一圆，亮面两段弧（和网页端 moonLitPath 同一个办法）
    func moon(_ phase: Double, _ cx: CGFloat, _ cy: CGFloat, _ r: CGFloat) {
        if s.mono { Draw.moonMono(&c, phase: phase, cx: cx, cy: cy, r: r); return }
        let night = s.onBg.lum > 0.4, inked = s.kind == .p4 && !s.dark
        let lit: Ink = inked ? .white : night ? Ink(0xffe9a8) : Ink(0xf5b920)
        let dim: Ink = inked ? s.ink : s.bg.mix(s.onBg, 0.22)
        fill(Pen.circle(cx, cy, r), dim)
        let rx = CGFloat(max(0.01, abs(cos(2 * Double.pi * phase)))) * r
        let waxing = phase < 0.5, gibbous = phase > 0.25 && phase < 0.75
        var pts: [CGPoint] = []
        // 外沿半圈：从顶上走到底下，上弦走右边、下弦走左边
        for i in 0...24 {
            let a = -Double.pi / 2 + Double.pi * Double(i) / 24 * (waxing ? 1 : -1)
            pts.append(CGPoint(x: cx + CGFloat(cos(a)) * r, y: cy + CGFloat(sin(a)) * r))
        }
        // 明暗界线：从底下回到顶上
        for i in 0...24 {
            let a = Double.pi / 2 + Double.pi * Double(i) / 24 * (gibbous == waxing ? 1 : -1)
            pts.append(CGPoint(x: cx + CGFloat(cos(a)) * rx, y: cy + CGFloat(sin(a)) * r))
        }
        fill(Pen.poly(pts), lit)
        if inked { line(Pen.circle(cx, cy, r), s.ink, r * 0.16) }
    }

    /// 红皮肤的剪贴字块（几号、连续几天）。返回右边缘
    @discardableResult
    func tiles(_ t: String, _ x: CGFloat, _ top: CGFloat, _ z: CGFloat) -> CGFloat {
        let white = s.onAccent, w = z * 0.82
        var cx = x
        for (i, ch) in t.enumerated() {
            let dark = i % 2 == 0
            save()
            turn(dark ? -4.5 : 3.5, cx + w / 2, top + z / 2)
            if !dark { c.translateBy(x: 0, y: z * 0.055) }
            fill(Pen.rough(cx - 2.5, top - 2.5, cx + w + 2.5, top + z + 2.5, 2, 31 + i), dark ? white : .black)
            fill(Pen.rough(cx, top, cx + w, top + z, 2, 41 + i), dark ? .black : white)
            mid(String(ch), cx + w / 2, top + z * 0.83, num(z * 0.92, dark ? white : s.accent))
            restore()
            cx += w + z * 0.08
        }
        return cx
    }

    private var tiled: Bool { s.kind == .p5 && !s.mono }

    /// 大数字：红的是字块，其余直接写。base = 基线，size = 字号。返回右边缘
    @discardableResult
    func big(_ t: String, _ x: CGFloat, _ base: CGFloat, _ size: CGFloat, _ ink: Ink) -> CGFloat {
        if tiled {
            let z = size * 0.80
            return tiles(t, x + 1.5, base - z * 0.90, z)
        }
        // 蓝粉的大数字后面错开一道青影，和大牌上的罗马数字一个做法
        if let sh = s.trail, ink == s.hero { left(t, x + size * 0.045, base + size * 0.035, num(size, sh)) }
        return left(t, x - size * (s.kind == .p3 ? 0 : 0.035), base, num(size, ink))
    }

    func bigWidth(_ t: String, _ size: CGFloat) -> CGFloat {
        if tiled {
            let z = size * 0.80
            return CGFloat(t.count) * z * 0.90 - z * 0.08 + 1.5
        }
        return width(t, num(size, .clear))
    }
}

// ── 场景 ────────────────────────────────────────────────────────────

/// 小组件背后的画面（第 41 批 eu），逐一对位安卓的 VelvetScene.java：
///   · 蓝粉：整块沉在水里——顶上是透着光的水面，几道光柱斜着打下来，边上两枚气泡；
///   · 黄：右上角斜切进来一块蓝天白云，夜里是满天星；
///   · 红：一颗炸开的大红星垫在日期后面；「今日」右上角空着，天上是红黑相间的弧、底下一排黑白的楼。
extension Pen {
    private func shape(_ v: [CGFloat]) -> Path {
        Pen.poly(stride(from: 0, to: v.count - 1, by: 2).map { CGPoint(x: v[$0], y: v[$0 + 1]) })
    }

    /// 上下两种颜色的渐变铺满一块
    private func fade(_ p: Path, _ y0: CGFloat, _ y1: CGFloat, _ a: Ink, _ b: Ink) {
        c.fill(p, with: .linearGradient(Gradient(colors: [a.color, b.color]), startPoint: CGPoint(x: 0, y: y0), endPoint: CGPoint(x: 0, y: y1)))
    }

    /// 从左到右一道水波：顶上封到画面外，下沿起伏
    private func swell(_ y: CGFloat, _ amp: CGFloat, _ slip: CGFloat) -> Path {
        var p = Path()
        p.move(to: CGPoint(x: 0, y: -2))
        p.addLine(to: CGPoint(x: W, y: -2))
        p.addLine(to: CGPoint(x: W, y: y))
        let step = W / 4
        for n in stride(from: 3, through: 0, by: -1) {
            let i = CGFloat(n)
            let a: CGFloat = sin(i * 2.1 + slip) * amp
            let b: CGFloat = sin(i * 1.3 + slip + 1.4) * amp
            let to = CGPoint(x: step * i, y: y + (a + b) * 0.3)
            let c1 = CGPoint(x: step * (i + 0.66), y: y + a)
            let c2 = CGPoint(x: step * (i + 0.33), y: y + b)
            p.addCurve(to: to, control1: c1, control2: c2)
        }
        p.closeSubpath()
        return p
    }

    private func sea() {
        fade(Path(CGRect(x: 0, y: 0, width: W, height: H)), 0, H, s.bg, s.deep)
        // 斜插下来的暗柱、透下来的光
        fill(shape([W * 0.86, 0, W * 1.02, 0, W * 0.74, H, W * 0.50, H]), s.deep.alpha(0.42))
        fill(shape([W * 0.40, 0, W * 0.47, 0, W * 0.30, H, W * 0.16, H]), s.foam.alpha(0.13))
        fill(shape([W * 0.56, 0, W * 0.60, 0, W * 0.47, H, W * 0.40, H]), s.foam.alpha(0.10))
        // 水面
        fill(swell(13, 4.6, 0.4), s.foam.alpha(0.20))
        fill(swell(5.4, 3.2, 2.2), s.foam.alpha(0.46))
        // 气泡
        line(Pen.circle(W - 13, H - 15, 4.2), s.foam.alpha(0.62), 1.2)
        line(Pen.circle(W - 22, H - 26, 2.2), s.foam.alpha(0.62), 1.1)
    }

    /// 天从 from 切进来，到 low 为止：右上角一块四边形，左边那条斜着
    private func sky(_ from: CGFloat, _ low: CGFloat) {
        let w = W - from
        save()
        c.clip(to: shape([from, -2, W + 2, -2, W + 2, low, from + w * 0.30, low * 0.86]))
        fade(Path(CGRect(x: 0, y: 0, width: W + 2, height: low + 2)), 0, low, s.sky, s.haze)
        if s.dark {
            for i in 0..<16 { fill(Pen.circle(from + Pen.jit(5, i) * w, Pen.jit(6, i) * low, 0.5 + Pen.jit(7, i) * 0.9), .white) }
        } else {
            cloud(from + w * 0.72, low * 0.86, w * 0.30)
            cloud(from + w * 0.34, low * 0.52, w * 0.15)
        }
        restore()
    }

    /// 一团云：一串圆叠出来，底边平着
    private func cloud(_ cx: CGFloat, _ base: CGFloat, _ r: CGFloat) {
        let at: [(CGFloat, CGFloat)] = [(-0.95, 0.26), (-0.52, 0.42), (0, 0.56), (0.50, 0.40), (0.94, 0.24)]
        for (x, k) in at { fill(Pen.circle(cx + x * r, base - k * r * 0.52, k * r), .white) }
        fill(Path(CGRect(x: cx - r * 1.05, y: base - r * 0.10, width: r * 2.1, height: r * 0.26)), .white)
    }

    /// App 里那颗炸开的星（burst.ts 的 STAR）
    private func burst(_ cx: CGFloat, _ cy: CGFloat, _ k: CGFloat, _ sx: CGFloat) {
        let v: [(CGFloat, CGFloat)] = [(-30, -135), (17, -63), (130, -110), (83, -30), (163, 33), (57, 45), (53, 128), (-12, 68), (-158, 137), (-83, 40), (-158, -38), (-60, -53)]
        fill(Pen.poly(v.map { CGPoint(x: cx + $0.0 * k * sx, y: cy + $0.1 * k) }), s.accent)
    }

    /// 右边天上的弧、底下一排楼。base = 楼脚；从 l 画到右边
    func town(_ l: CGFloat, _ base: CGFloat) {
        if s.mono { return }
        save()
        c.clip(to: shape([l + 26, -2, W + 2, -2, W + 2, base, l, base]))
        let cx = W - 34
        for i in 0..<5 { line(Pen.circle(cx, base + 78, 96 + CGFloat(i) * 22), s.accent, 11) }
        var x: CGFloat = l + 4
        var i = 0
        while x < W {
            let w: CGFloat = 9 + Pen.jit(41, i) * 9
            let h: CGFloat = 8 + Pen.jit(43, i) * Pen.jit(44, i) * 30
            let top: CGFloat = base - h, r: CGFloat = x + w
            let lean: CGFloat = (x + w / 2 - cx) * 0.05
            let r2: CGFloat = r + lean, side: CGFloat = r2 + 2.6, foot: CGFloat = r + 2.6
            let dim = i % 3 == 2, face = dim ? Ink(0x5b5960) : i % 3 == 1 ? Ink(0xa9a6a2) : Ink(0xf4f1ea)
            fill(shape([x + lean, top, r2, top, r, base, x, base]), face)
            fill(shape([r2, top, side, top + 1.6, foot, base, r, base]), .black)
            // 一层层的窗
            let wx: CGFloat = x + 2 + lean * 0.5
            var y: CGFloat = top + 3
            while y < base - 2 {
                fill(Path(CGRect(x: wx, y: y, width: w - 4, height: 1.6)), dim ? Ink(0xd8d4cc) : Ink(0x1b1a1d))
                y += 4.2
            }
            x += w + 2.6 + Pen.jit(47, i) * 2
            i += 1
        }
        restore()
    }
}

/// 锁屏那几块（圆形、扁条）和单色月相用的零件。锁屏是系统染色的单色画面，颜色一律「白 + 不透明度」，
/// 只有形状跟着皮肤走。坐标按组件的高度算比例，不走 Pen 的格子。
enum Draw {
    enum TextAlign { case left, center, right }

    /// 小板 / 条 / 格子：蓝粉斜切（切多少由 cut 定），黄是药丸，红是毛边，自定义是圆角
    static func plate(_ kind: Skin.Kind, _ l: CGFloat, _ t: CGFloat, _ r: CGFloat, _ b: CGFloat, cut: CGFloat, seed: Int = 5) -> Path {
        kind == .p3 ? Pen.slab(l, t, r, b, cut) : Pen.plate(kind, l, t, r, b, seed)
    }

    /// 任务前面的小记号；重要的换成星（蓝粉保持原来那枚斜切小标记）
    static func mark(_ ctx: inout GraphicsContext, _ kind: Skin.Kind, x: CGFloat, y: CGFloat, w: CGFloat, h: CGFloat, important: Bool) {
        let shade = GraphicsContext.Shading.color(.white.opacity(important ? 1 : 0.5))
        let cx = x + w / 2, cy = y + h / 2
        switch kind {
        case .p3:
            ctx.fill(Pen.poly([CGPoint(x: x + w * 0.38, y: y), CGPoint(x: x + w, y: y), CGPoint(x: x + w * 0.62, y: y + h), CGPoint(x: x, y: y + h)]), with: shade)
        case .p4: ctx.fill(important ? Pen.spark(cx, cy, w * 0.62) : Pen.circle(cx, cy, w * 0.27), with: shade)
        case .p5: ctx.fill(important ? Pen.penta(cx, cy, w * 0.58) : Pen.rough(cx - w * 0.32, cy - w * 0.32, cx + w * 0.32, cy + w * 0.32, w * 0.2, 3), with: shade)
        case .plain: ctx.fill(important ? Pen.penta(cx, cy, w * 0.55) : Pen.circle(cx, cy, w * 0.25), with: shade)
        }
    }

    /// 画一段文字，y 是真正的基线（以前按 0.8 倍字号估，中文会落低一截、贴着板子底边）
    @discardableResult
    static func text(_ ctx: inout GraphicsContext, _ s: String,
                     size: CGFloat, color: Color, bold: Bool = true, slant: Bool = false, serif: Bool = false,
                     x: CGFloat, baselineY: CGFloat, align: TextAlign = .left) -> CGFloat {
        guard !s.isEmpty else { return 0 }
        let resolved = ctx.resolve(Text(s).font(.system(size: size, weight: bold ? .bold : .regular, design: serif ? .serif : .default)).foregroundColor(color))
        let m = resolved.measure(in: CGSize(width: CGFloat.greatestFiniteMagnitude, height: CGFloat.greatestFiniteMagnitude))
        let ox = align == .left ? x : align == .center ? x - m.width / 2 : x - m.width
        let at = CGPoint(x: ox, y: baselineY - resolved.firstBaseline(in: m))
        if slant {
            var k = ctx
            k.translateBy(x: 0, y: baselineY)
            k.concatenate(CGAffineTransform(a: 1, b: 0, c: kSkew, d: 1, tx: 0, ty: 0))
            k.translateBy(x: 0, y: -baselineY)
            k.draw(resolved, at: at, anchor: .topLeading)
        } else {
            ctx.draw(resolved, at: at, anchor: .topLeading)
        }
        return m.width
    }

    static func measure(_ ctx: GraphicsContext, _ s: String, size: CGFloat, bold: Bool = true, serif: Bool = false) -> CGFloat {
        guard !s.isEmpty else { return 0 }
        let resolved = ctx.resolve(Text(s).font(.system(size: size, weight: bold ? .bold : .regular, design: serif ? .serif : .default)))
        return resolved.measure(in: CGSize(width: CGFloat.greatestFiniteMagnitude, height: CGFloat.greatestFiniteMagnitude)).width
    }

    /// 截断到能塞进 maxW 的长度，超出加省略号
    static func fit(_ ctx: GraphicsContext, _ s: String?, size: CGFloat, bold: Bool = true, maxW: CGFloat) -> String {
        guard let s = s, !s.isEmpty else { return "" }
        if measure(ctx, s, size: size, bold: bold) <= maxW { return s }
        var n = s.count - 1
        while n > 0 {
            let t = String(s.prefix(n)) + "…"
            if measure(ctx, t, size: size, bold: bold) <= maxW { return t }
            n -= 1
        }
        return ""
    }

    /// 单色月相：白圈 + 白亮面（锁屏和「色调」模式用；彩色版见 Pen.moon）
    static func moonMono(_ ctx: inout GraphicsContext, phase: Double, cx: CGFloat, cy: CGFloat, r: CGFloat) {
        ctx.stroke(Pen.circle(cx, cy, r), with: .color(.white.opacity(0.6)), lineWidth: max(1, r * 0.16))
        let illum = (1 - cos(2 * Double.pi * phase)) / 2
        ctx.fill(Pen.circle(cx, cy, r * 0.62 * CGFloat(max(0.15, illum))), with: .color(.white))
    }
}
