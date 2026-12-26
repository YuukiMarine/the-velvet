import SwiftUI

/// 一个颜色（sRGB，四个 0–1 的数）。不直接用 SwiftUI 的 Color 存：
/// 要算对比度、要在两个颜色之间取中间色，Color 拆不开。
struct Ink: Equatable {
    var r = 0.0, g = 0.0, b = 0.0, a = 1.0

    init(_ r: Double, _ g: Double, _ b: Double, _ a: Double = 1) {
        self.r = r; self.g = g; self.b = b; self.a = a
    }

    /// "#rrggbb"；读不出来就给 nil
    init?(hex: String) {
        var t = hex.trimmingCharacters(in: .whitespacesAndNewlines)
        if t.hasPrefix("#") { t.removeFirst() }
        guard t.count == 6, let v = UInt32(t, radix: 16) else { return nil }
        self.init(Double((v >> 16) & 0xFF) / 255, Double((v >> 8) & 0xFF) / 255, Double(v & 0xFF) / 255)
    }

    /// 写死在代码里的色值用这个（0x1b57ff）
    init(_ v: UInt32) {
        self.init(Double((v >> 16) & 0xFF) / 255, Double((v >> 8) & 0xFF) / 255, Double(v & 0xFF) / 255)
    }

    static let white = Ink(1, 1, 1), black = Ink(0, 0, 0), clear = Ink(0, 0, 0, 0)

    var color: Color { Color(.sRGB, red: r, green: g, blue: b, opacity: a) }

    /// 往 o 走 t（0–1）
    func mix(_ o: Ink, _ t: Double) -> Ink {
        Ink(r + (o.r - r) * t, g + (o.g - g) * t, b + (o.b - b) * t, a + (o.a - a) * t)
    }

    func alpha(_ v: Double) -> Ink { Ink(r, g, b, v) }

    /// 亮度（sRGB → 线性），算对比度用
    var lum: Double {
        func lin(_ x: Double) -> Double { x <= 0.03928 ? x / 12.92 : pow((x + 0.055) / 1.055, 2.4) }
        return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b)
    }

    func contrast(_ o: Ink) -> Double {
        let x = lum, y = o.lum
        return (max(x, y) + 0.05) / (min(x, y) + 0.05)
    }

    /// 用户挑的颜色可能太浅或太深：往黑 / 白方向挪到在 bg 上读得清为止
    func legible(on bg: Ink, _ want: Double) -> Ink {
        let to: Ink = bg.lum > 0.4 ? .black : .white
        for i in 0...10 {
            let v = mix(to, Double(i) * 0.09)
            if v.contrast(bg) >= want { return v }
        }
        return to
    }
}

/// 小组件的皮肤（第 38 批 hh）：App 用哪套，桌面上就是哪套。逐值对位安卓的 VelvetSkin.java，改色时两边一起改；
/// 颜色都取自网页端 index.css 里同一套变量。
///   · p3    蓝 / 粉：整块沉在水里，斜切板、斜体大数字带一道青影；
///   · p4    黄：一角蓝天，奶油纸、药丸形、衬线数字、四角星；
///   · p5    红：黑底一颗炸开的红星，剪贴字块、毛边纸、五角星、天边一排楼；
///   · plain 自定义：圆角卡片，强调色用用户自己挑的那个。
/// 夜间按快照的 dark 位换一组颜色（红的本来就不进夜间）。蓝皮肤夜间的强调色是绿 #3ecf8e，网页端就是这么定的，别改回蓝。
struct Skin {
    enum Kind { case p3, p4, p5, plain }

    let kind: Kind
    let dark: Bool

    /// 主屏「色调」模式（iOS 18 起）：系统把整块画布当模板图——只认不透明度，按主色单色染。
    /// 彩色在这里没有意义（实测：原样画出来是一整块白板），所以换成「白 + 不透明度分层」：
    /// 亮 = 主角，暗 = 底板和空槽；压着字的板子必须比字暗得多，不然字就没了。
    var mono = false

    /// 整块的底、底上的装饰（圆环）
    var bg = Ink.clear, veil = Ink.clear
    /// 场景用的几样（见 VelvetDraw 里的「场景」）：水底、水光；天顶、天边
    var deep = Ink.clear, foam = Ink.clear, sky = Ink.clear, haze = Ink.clear
    /// 大数字后面错开的那道影，没有就不画
    var trail: Ink?
    /// 直接写在底上的字：正文、次要、大数字
    var onBg = Ink.black, onBgSoft = Ink.black, hero = Ink.black
    /// 放内容的那张纸，和纸上的字
    var sheet = Ink.white, sheetLine = Ink.white, ink = Ink.black, soft = Ink.black
    /// 强调色、压在强调色上的字、当文字用的强调色（保证读得清）
    var accent = Ink.black, onAccent = Ink.white, accentInk = Ink.black
    /// 进度条的空槽：纸上的、底上的
    var track = Ink.clear, trackBg = Ink.clear
    /// 截止日记号；来不及了（逾期 / 今天 / 两天内）；重要
    var due = Ink.black, urgent = Ink.black, star = Ink.black
    /// 月历里「今天」那一格
    var today = Ink.black, onToday: Ink?
    /// 记录深浅四档，和没记的那一格
    var heat: [Ink] = []
    var none = Ink.clear
    /// 直接画在底上时换一套深浅（水里的蓝格子看不见），没有就用同一套
    var heatBg: [Ink]?

    init(_ kind: Kind, dark: Bool) { self.kind = kind; self.dark = dark }

    static func of(_ s: VelvetSnapshot) -> Skin {
        let v = colored(s)
        return s.mono ? tinted(v.kind) : v
    }

    /// 锁屏只要形状（颜色由系统染）
    static func kind(_ s: VelvetSnapshot) -> Kind { colored(s).kind }

    private static func colored(_ s: VelvetSnapshot) -> Skin {
        guard s.present else { return blue(false) } // 从没打开过：App 的默认皮肤就是蓝
        switch s.skinName {
        case "yellow": return yellow(s.dark)
        case "red": return red()
        case "pink": return pink(s.dark)
        case "custom": return plain(s.dark, s.accent)
        default: return blue(s.dark)
        }
    }

    /// 记了几条 → 深浅。0 条是「没记」那一格的颜色
    func shade(_ count: Int, onBg over: Bool = false) -> Ink {
        if count <= 0 { return over ? trackBg : none }
        let step = count >= 6 ? 3 : count >= 4 ? 2 : count >= 2 ? 1 : 0
        if over, let deepHeat = heatBg { return deepHeat[step] }
        return heat[step]
    }

    /// 压在 plate 上的字用深的还是浅的
    func on(_ plate: Ink) -> Ink {
        if mono { return .white }
        let light = ink.lum < bg.lum
        let a = light || kind == .p5 ? ink : bg
        let b = kind == .p5 ? Ink(0xf8f8f6) : light ? .white : ink
        return a.contrast(plate) >= b.contrast(plate) ? a : b
    }

    // ── 各套颜色 ────────────────────────────────────────────────────

    private mutating func steps(_ t: [Double]) { heat = t.map { sheet.mix(accent, $0) } }

    /// 没单独指定的那几样，按这套颜色推出来
    private mutating func settle() {
        onBg = ink; onBgSoft = soft; hero = accent; accentInk = accent; trackBg = track
        today = ink
        if onToday == nil { onToday = bg }
        steps([0.17, 0.40, 0.70, 1])
    }

    /// 蓝粉沉在水里：直接写在底上的字全换成浅的，热力格、进度条也换一套在水里看得见的
    private mutating func dive() {
        onBg = .white; onBgSoft = foam.mix(.white, 0.35); hero = .white
        trail = dark ? accent.mix(bg, 0.25) : foam.mix(sheetLine, 0.6)
        trackBg = bg.mix(deep, 0.62)
        heatBg = [bg.mix(foam, 0.34), bg.mix(foam, 0.62), foam, .white]
    }

    private static func blue(_ dark: Bool) -> Skin {
        var s = Skin(.p3, dark: dark)
        if dark {
            s.bg = Ink(0x0c3a4a); s.deep = Ink(0x050d1f); s.foam = Ink(0x7fffd0); s.veil = Ink(0x0d2b26); s.sheet = Ink(0x10203f); s.sheetLine = Ink(0x1f6b52)
            s.ink = Ink(0xe9f6f1); s.soft = Ink(0x9fb6c6); s.accent = Ink(0x3ecf8e); s.onAccent = Ink(0x062015)
            s.track = Ink(0x223a66); s.none = Ink(0x1a2d55); s.due = Ink(0xff5a93); s.urgent = Ink(0xff8fb4); s.star = Ink(0xfbbf24)
            s.onToday = s.bg
        } else {
            s.bg = Ink(0x1478ff); s.deep = Ink(0x0322a0); s.foam = Ink(0x9df3ff); s.veil = Ink(0xe2f2fa); s.sheet = .white; s.sheetLine = Ink(0x21e2ff)
            s.ink = Ink(0x0a1230); s.soft = Ink(0x5d6b86); s.accent = Ink(0x1b57ff); s.onAccent = .white
            s.track = Ink(0xdbe8f2); s.none = Ink(0xe6eff6); s.due = Ink(0xf0417f); s.urgent = Ink(0xd81e60); s.star = Ink(0xf59e0b)
            s.onToday = .white
        }
        s.settle()
        s.dive()
        return s
    }

    private static func pink(_ dark: Bool) -> Skin {
        var s = Skin(.p3, dark: dark)
        if dark {
            s.bg = Ink(0x5a1840); s.deep = Ink(0x14050e); s.foam = Ink(0xffb3d6); s.veil = Ink(0x2f1226); s.sheet = Ink(0x2a1020); s.sheetLine = Ink(0x7a2d54)
            s.ink = Ink(0xffeaf4); s.soft = Ink(0xd9aec4); s.accent = Ink(0xff5fa2); s.onAccent = Ink(0x2b0714)
            s.track = Ink(0x4a2038); s.none = Ink(0x3d1830); s.due = Ink(0xff9a55); s.urgent = Ink(0xffb27a); s.star = Ink(0xfbbf24)
            s.onToday = s.bg
        } else {
            s.bg = Ink(0xff5fa6); s.deep = Ink(0xa30b4e); s.foam = Ink(0xffe1f0); s.veil = Ink(0xfbe3ef); s.sheet = .white; s.sheetLine = Ink(0xffb0d4)
            s.ink = Ink(0x2b0a1c); s.soft = Ink(0x836274); s.accent = Ink(0xe11d74); s.onAccent = .white
            s.track = Ink(0xf6dce8); s.none = Ink(0xfbe9f2); s.due = Ink(0xff8a3d); s.urgent = Ink(0xc2410c); s.star = Ink(0xf59e0b)
            s.onToday = .white
        }
        s.settle()
        s.dive()
        return s
    }

    private static func yellow(_ dark: Bool) -> Skin {
        var s = Skin(.p4, dark: dark)
        if dark {
            s.bg = Ink(0x241447); s.sky = Ink(0x0b0628); s.haze = Ink(0x3b2a86); s.veil = Ink(0x2f1c5c); s.sheet = Ink(0x33205f); s.sheetLine = Ink(0x47327c)
            s.ink = Ink(0xf3ecff); s.soft = Ink(0xb7a6dc); s.accent = Ink(0xffd900); s.onAccent = Ink(0x131313)
            s.track = Ink(0x4b3685); s.none = Ink(0x3d2870); s.due = Ink(0x8fd0f4); s.urgent = Ink(0xffab8a); s.star = Ink(0xffd900)
        } else {
            s.bg = Ink(0xffd900); s.sky = Ink(0x3a9cf4); s.haze = Ink(0xb4e4ff); s.veil = Ink(0xffcb0a); s.sheet = Ink(0xfff6d0); s.sheetLine = Ink(0xf0dc8c)
            s.ink = Ink(0x131313); s.soft = Ink(0x716746); s.accent = Ink(0xf9a11b); s.onAccent = Ink(0x131313)
            s.track = Ink(0xf0e1a4); s.none = Ink(0xf7eab4); s.due = Ink(0x2e6be0); s.urgent = Ink(0xcf3418); s.star = Ink(0xf08a00)
        }
        s.settle()
        s.onBg = s.ink
        s.onBgSoft = dark ? s.soft : Ink(0x473b00)
        s.hero = s.ink                       // 黄底上橙字读不清，大数字一律墨色
        s.accentInk = s.ink
        s.today = s.ink
        s.onToday = dark ? s.bg : Ink(0xffd900)
        s.trackBg = dark ? Ink(0x4b3685) : Ink(0xe8bf00)
        if dark { s.heat = [Ink(0x48338a), Ink(0x6b50b8), Ink(0xa68ce8), Ink(0xffd900)] }
        return s
    }

    private static func red() -> Skin {
        var s = Skin(.p5, dark: false)
        s.bg = .black; s.veil = Ink(0x8e0000); s.sheet = Ink(0xf0e9df); s.sheetLine = Ink(0xf8f8f6)
        s.ink = Ink(0x050505); s.soft = Ink(0x66625b); s.accent = Ink(0xc00008); s.onAccent = Ink(0xf8f8f6)
        s.track = Ink(0xd6ccbd); s.none = Ink(0xe0d7ca); s.due = Ink(0x050505); s.urgent = Ink(0xc00008); s.star = Ink(0xc00008)
        s.onBg = Ink(0xf8f8f6); s.onBgSoft = Ink(0xc9c3b9); s.hero = Ink(0xf8f8f6); s.accentInk = s.accent
        s.trackBg = Ink(0x4a4744)
        s.today = s.ink; s.onToday = Ink(0xf8f8f6)
        s.steps([0.20, 0.46, 0.80, 1])
        return s
    }

    private static func plain(_ dark: Bool, _ color: Ink) -> Skin {
        var s = Skin(.plain, dark: dark)
        if dark {
            s.bg = Ink(0x111827); s.sheet = Ink(0x1f2937); s.ink = Ink(0xf3f4f6); s.soft = Ink(0x9ca3af)
            s.track = Ink(0x374151); s.none = Ink(0x2b3646); s.due = Ink(0xf87171); s.urgent = Ink(0xfca5a5); s.star = Ink(0xfbbf24)
            s.onToday = s.bg
        } else {
            s.bg = .white; s.sheet = Ink(0xf3f4f8); s.ink = Ink(0x111827); s.soft = Ink(0x616876)
            s.track = Ink(0xdfe2ea); s.none = Ink(0xe6e8ef); s.due = Ink(0xef4444); s.urgent = Ink(0xdc2626); s.star = Ink(0xf59e0b)
            s.onToday = .white
        }
        s.sheetLine = s.sheet
        s.accent = color.legible(on: s.sheet, 1.9)
        s.veil = s.bg.mix(s.accent, dark ? 0.16 : 0.09)
        s.onAccent = Ink.white.contrast(s.accent) >= 2.6 ? .white : Ink(0x111827)
        s.settle()
        s.accentInk = color.legible(on: s.sheet, 3.4)
        s.hero = color.legible(on: s.bg, 3.4)
        return s
    }

    /// 「色调」模式：形状还是这套皮肤的，颜色换成白 + 不透明度
    static func tinted(_ kind: Kind) -> Skin {
        var s = Skin(kind, dark: false)
        s.mono = true
        let w = Ink.white
        s.onBg = w; s.onBgSoft = w.alpha(0.72); s.hero = w
        s.sheet = w.alpha(0.11); s.ink = w; s.soft = w.alpha(0.70)
        s.accent = w; s.onAccent = w; s.accentInk = w
        s.track = w.alpha(0.22); s.trackBg = w.alpha(0.22)
        s.due = w; s.urgent = w; s.star = w
        s.today = w; s.onToday = w              // 今天那格是整块白，数字从白里挖出来（见 Pen.cut）
        s.heat = [w.alpha(0.36), w.alpha(0.55), w.alpha(0.78), w]
        s.none = w.alpha(0.12)
        return s
    }
}
