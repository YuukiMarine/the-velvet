import CoreText
import SwiftUI
import UIKit

// 第 47 批 e：皮肤自己的大字。数字、英文用包里带的那几份字（Fonts 文件夹，和网页端、安卓同一套字形），
// 先取出字的轮廓再画——SwiftUI 的字描不了边、压不扁，轮廓可以。中文也走这条路时用系统字。

/// 一种写法。face：blue 蓝的斜体大数字；yellow 黄的细衬线、flare 黄的日子、ynum、yday 黄的日期；red 红的剪字、slab 红的粗衬线、
/// narrow 水里的 WEEKDAY；heavy 系统的重体（中文、自定义皮肤的数字）。slant 斜多少，wide 横着拉多少，gap 字距（几个字宽）。
struct Show {
    var face: String
    var size: CGFloat
    var ink: Ink
    var slant: CGFloat = 0
    var wide: CGFloat = 1
    var gap: CGFloat = 0
}

/// 字的轮廓，按 100 磅存一份，用的时候再缩放。一条时间线有上百帧，同样的字只取一次
private enum Letters {
    private static var fonts: [String: CTFont] = [:]
    private static var kept: [String: (path: Path, width: CGFloat)] = [:]
    private static let lock = NSLock()

    private static func font(_ face: String) -> CTFont {
        if let f = fonts[face] { return f }
        var f: CTFont = UIFont.systemFont(ofSize: 100, weight: .heavy) as CTFont
        if face != "heavy",
           let url = Bundle.main.url(forResource: "velvet-" + face, withExtension: "ttf", subdirectory: "Fonts"),
           let data = CGDataProvider(url: url as CFURL), let raw = CGFont(data) {
            f = CTFontCreateWithGraphicsFont(raw, 100, nil, nil)
        }
        fonts[face] = f
        return f
    }

    static func of(_ t: String, _ face: String, _ gap: CGFloat) -> (path: Path, width: CGFloat) {
        lock.lock()
        defer { lock.unlock() }
        let key = "\(face)|\(gap)|\(t)"
        if let v = kept[key] { return v }
        let line = CTLineCreateWithAttributedString(NSAttributedString(string: t, attributes: [
            NSAttributedString.Key(kCTFontAttributeName as String): font(face),
            NSAttributedString.Key(kCTKernAttributeName as String): gap * 100,
        ]) as CFAttributedString)
        let out = CGMutablePath()
        for run in CTLineGetGlyphRuns(line) as! [CTRun] {
            let n = CTRunGetGlyphCount(run)
            guard n > 0 else { continue }
            var glyphs = [CGGlyph](repeating: 0, count: n), at = [CGPoint](repeating: .zero, count: n)
            CTRunGetGlyphs(run, CFRange(location: 0, length: n), &glyphs)
            CTRunGetPositions(run, CFRange(location: 0, length: n), &at)
            // 这一截实际用的字体：包里的字没有的（中文），系统会换一份来补
            let style = CTRunGetAttributes(run) as NSDictionary
            guard let used = style[kCTFontAttributeName as String] else { continue }
            let f = used as! CTFont
            for i in 0..<n {
                guard let g = CTFontCreatePathForGlyph(f, glyphs[i], nil) else { continue }
                // 字形的 y 朝上，画布的 y 朝下
                out.addPath(g, transform: CGAffineTransform(a: 1, b: 0, c: 0, d: -1, tx: at[i].x, ty: -at[i].y))
            }
        }
        let v = (path: Path(out), width: CGFloat(CTLineGetTypographicBounds(line, nil, nil, nil)))
        kept[key] = v
        return v
    }
}

extension Pen {
    enum Side { case left, mid, right }

    func width(_ t: String, _ f: Show) -> CGFloat { t.isEmpty ? 0 : Letters.of(t, f.face, f.gap).width * f.size / 100 * f.wide }

    /// 缩到这么宽以内
    func shrink(_ f: Show, _ t: String, _ room: CGFloat) -> Show {
        let w = width(t, f)
        guard w > room, w > 0 else { return f }
        var v = f
        v.size *= room / w
        return v
    }

    /// 写一行。ring = 外面先描一圈（edge 是描边的总宽，两边各一半）；only = 只要描边那一层（叠着贴的剪字要分几遍印）。
    /// 返回另一头停在哪：靠左写的给右端，靠右写的给左端
    @discardableResult
    func show(_ t: String, _ x: CGFloat, _ base: CGFloat, _ f: Show, _ side: Side = .left, ring: Ink? = nil, edge: CGFloat = 0, join: CGLineJoin = .round) -> CGFloat {
        guard !t.isEmpty else { return x }
        let g = Letters.of(t, f.face, f.gap), k = f.size / 100, w = g.width * k * f.wide
        let x0 = side == .left ? x : side == .mid ? x - w / 2 : x - w
        let p = g.path.applying(CGAffineTransform(a: k * f.wide, b: 0, c: -f.slant * k, d: k, tx: x0, ty: base))
        if let r = ring { line(p, r, edge, join: join) }
        fill(p, f.ink)
        return side == .right ? x0 : x0 + w
    }

    /// 一串坐标连成的块
    func block(_ v: CGFloat...) -> Path {
        Pen.poly(stride(from: 0, to: v.count - 1, by: 2).map { CGPoint(x: v[$0], y: v[$0 + 1]) })
    }

    func rect(_ l: CGFloat, _ t: CGFloat, _ r: CGFloat, _ b: CGFloat) -> Path { Path(CGRect(x: l, y: t, width: r - l, height: b - t)) }

    func dash(_ x1: CGFloat, _ y1: CGFloat, _ x2: CGFloat, _ y2: CGFloat, _ i: Ink, _ w: CGFloat) {
        var p = Path()
        p.move(to: CGPoint(x: x1, y: y1))
        p.addLine(to: CGPoint(x: x2, y: y2))
        line(p, i, w)
    }

    /// 上下（或左右）渐变铺一块
    func fade(_ p: Path, _ colors: [(Ink, CGFloat)], from a: CGPoint, to b: CGPoint) {
        c.fill(p, with: .linearGradient(Gradient(stops: colors.map { Gradient.Stop(color: $0.0.color, location: $0.1) }), startPoint: a, endPoint: b))
    }
}
