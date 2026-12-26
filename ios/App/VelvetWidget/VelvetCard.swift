import SwiftUI

/// 塔罗牌（对位安卓 VelvetPen.java 的 card / picture / cardBack / nameTag）
extension Pen {

    /// 把图铺满一个框（可以倒过来）。vy = 竖着多出来的部分裁掉多少在上面（0 = 全裁下面）；zoom = 再放大一点，裁掉原画自带的边
    func picture(_ art: UIImage, _ l: CGFloat, _ t: CGFloat, _ w: CGFloat, _ h: CGFloat, vy: CGFloat, zoom: CGFloat = 1, upside: Bool) {
        guard art.size.width > 0, art.size.height > 0 else { return }
        save()
        if upside { turn(180, l + w / 2, t + h / 2) }
        let q = max(w / art.size.width, h / art.size.height) * zoom
        let dw = art.size.width * q, dh = art.size.height * q
        c.draw(Image(uiImage: art), in: CGRect(x: l + (w - dw) / 2, y: t + (h - dh) * vy, width: dw, height: dh))
        restore()
    }

    private func cardShape(_ l: CGFloat, _ t: CGFloat, _ r: CGFloat, _ b: CGFloat) -> Path {
        switch s.kind {
        case .p3: return Pen.slab(l, t, r, b, (r - l) * 0.09)
        case .p5: return Pen.rough(l, t, r, b, (r - l) * 0.045, 17)
        case .p4: return Pen.round(l, t, r, b, (r - l) * 0.105)
        case .plain: return Pen.round(l, t, r, b, (r - l) * 0.11)
        }
    }

    /// 今天的牌：带框的一整张，下面压一枚牌名签。没抽的时候是牌背。
    /// 牌面图上本来就印着罗马数字和英文名，这里只补中文名和逆位。
    func card(_ d: VelvetSnapshot, _ art: UIImage?, _ x: CGFloat, _ y: CGFloat, _ w: CGFloat, _ h: CGFloat) {
        let drawn = d.drawn
        save()
        // 黄皮肤的牌、红皮肤的字块都是随手一贴的样子：歪一点
        if s.kind == .p4 { turn(-2.6, x + w / 2, y + h / 2) } else if s.kind == .p5 { turn(-2.2, x + w / 2, y + h / 2) }
        defer { restore() }
        let e: CGFloat = 3      // 框的厚度
        if s.mono {
            // 色调模式：不透明的图和框都会变成一整块白，改成描边 + 罗马数字 / 牌名
            line(cardShape(x + 1, y + 1, x + w - 1, y + h - 1), Ink.white.alpha(0.9), 2, join: .miter)
            cardMark(d, x + w / 2, y + h * 0.43, w, .white)
            mid(fit(tagName(d), user(12, .white), w - 10), x + w / 2, y + h - 12, user(12, .white))
            return
        }
        let frame: Ink = s.kind == .p3 ? (s.dark ? s.accent : s.ink) : s.kind == .plain && s.dark ? s.track : .white
        // 投影：黄的一层软的，红的一层硬的，自定义淡淡一层；蓝粉靠框本身
        if s.kind == .p5 { fill(Pen.rough(x + e * 0.9, y + e, x + w + e * 1.5, y + h + e * 1.4, 3, 19), .black) } else if s.kind != .p3 {
            fill(cardShape(x + 0.4, y + e * 0.75, x + w - 0.4, y + h + e * 0.75), Ink(20 / 255, 12 / 255, 0, s.dark ? 0.35 : 0.15))
        }
        fill(cardShape(x, y, x + w, y + h), frame)
        let inside = cardShape(x + e, y + e, x + w - e, y + h - e)
        save()
        c.clip(to: inside)
        if drawn, let art = art { picture(art, x + e, y + e, w - e * 2, h - e * 2, vy: 0.5, upside: d.tarotReversed) } else {
            cardBack(d, x + e, y + e, w - e * 2, h - e * 2)
        }
        restore()
        nameTag(d, x, y, w, h, e, inside)
    }

    /// 牌背（今天还没抽 / 装的是没带小牌图的旧网页包）
    private func cardBack(_ d: VelvetSnapshot, _ x: CGFloat, _ y: CGFloat, _ w: CGFloat, _ h: CGFloat) {
        let cx = x + w / 2, cy = y + h * 0.43
        let base: Ink, lit: Ink
        switch s.kind {
        case .p4: base = Ink(s.dark ? 0x1a0e36 : 0x131313); lit = Ink(0xffd900)
        case .p5: base = s.accent; lit = .black
        case .p3: base = s.dark ? s.veil : s.accent.mix(.black, 0.12); lit = .white
        case .plain: base = s.accent.mix(.black, s.dark ? 0.55 : 0.08); lit = .white
        }
        fill(Path(CGRect(x: x, y: y, width: w, height: h)), base)
        let faint = lit.alpha(s.kind == .p5 ? 0.30 : 0.16)
        if s.kind == .p3 {
            fill(Pen.poly([CGPoint(x: x, y: y + h * 0.62), CGPoint(x: x + w, y: y + h * 0.18), CGPoint(x: x + w, y: y + h * 0.44), CGPoint(x: x, y: y + h * 0.88)]), faint)
        } else {
            line(Pen.circle(cx, cy, w * 0.40), faint, w * 0.07)
            line(Pen.circle(cx, cy, w * 0.60), faint, w * 0.05)
        }
        cardMark(d, cx, cy, w, lit)
    }

    /// 牌当中那一枚：有牌没图就把罗马数字写大，没抽是一颗星
    private func cardMark(_ d: VelvetSnapshot, _ cx: CGFloat, _ cy: CGFloat, _ w: CGFloat, _ lit: Ink) {
        if d.drawn, !d.tarotRoman.isEmpty {
            var f = num(w * 0.42, lit)
            let mw = width(d.tarotRoman, f)
            if mw > w * 0.8 { f.size *= w * 0.8 / mw }
            mid(d.tarotRoman, cx, cy + f.size * 0.36, f)
        } else {
            fill(s.kind == .p5 ? Pen.penta(cx, cy, w * 0.27) : Pen.spark(cx, cy, w * (s.kind == .p4 ? 0.29 : 0.27)), lit)
        }
    }

    private func tagName(_ d: VelvetSnapshot) -> String {
        d.drawn ? (d.tarotName ?? "") + (d.tarotReversed ? " 逆" : "") : "今天没抽"
    }

    /// 牌名签。蓝粉是横过整张牌的一条、自定义是牌底一格，正好把原画印的英文名收住；黄红是贴上去的一小块
    private func nameTag(_ d: VelvetSnapshot, _ x: CGFloat, _ y: CGFloat, _ w: CGFloat, _ h: CGFloat, _ e: CGFloat, _ inside: Path) {
        let drawn = d.drawn, most = w * 0.98
        var f = user(12 * max(1, h / 133), .white)     // 牌大签也大，不然盖不住原画的英文名
        f.slant = s.kind == .p3
        var name = tagName(d)
        while f.size > 9, width(name, f) + f.size * 1.3 > most { f.size -= 0.5 }
        name = fit(name, f, most - f.size * 1.3)
        let th = f.size * 1.66, cx = x + w / 2
        var tw = width(name, f) + f.size * 1.3, cy = y + h - th * 0.42
        switch s.kind {
        case .p3:
            f.ink = s.onAccent
            cy = y + h - th * 0.64
            fill(Pen.slab(x - 4, cy - th / 2, x + w + 1.5, cy + th / 2, th * 0.28), s.accent)
        case .p4:
            // 牌背是黑的，黑签贴上去看不见边：没抽的时候换成黄签
            let gold = s.dark || !drawn
            f.ink = Ink(gold ? 0x131313 : 0xffd900)
            tw = max(tw, w * 0.66)
            fill(Pen.round(cx - tw / 2, cy - th / 2, cx + tw / 2, cy + th / 2, th / 2), gold ? Ink(0xffd900) : s.ink)
        case .p5:
            f.ink = s.ink
            fill(Pen.rough(cx - tw / 2 - 1.6, cy - th / 2 - 1.4, cx + tw / 2 + 1.8, cy + th / 2 + 1.8, 2.4, 27), .black)
            fill(Pen.rough(cx - tw / 2, cy - th / 2, cx + tw / 2, cy + th / 2, 2.4, 23), s.onAccent)
        case .plain:
            f.ink = s.onAccent
            cy = y + h - e - th * 0.5
            save()
            c.clip(to: inside)
            fill(Path(CGRect(x: x + e, y: cy - th * 0.55, width: w - e * 2, height: th * 1.05 + e)), s.accent)
            restore()
        }
        mid(name, cx, cy + f.size * 0.37, f)
    }
}
