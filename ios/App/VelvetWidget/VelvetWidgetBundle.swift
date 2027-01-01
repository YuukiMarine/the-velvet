import WidgetKit
import SwiftUI

// ── Timeline ────────────────────────────────────────────────────────
// 组件不自己算数据：一切来自主 App 推进 App Group 的快照（对位安卓的 SharedPreferences）。
// 主 App 每次写快照都会 reloadAllTimelines，所以这里的定时刷新只是兜底。
// 第 5 轮：时间线不再只有一帧——零点那一帧换成快照里的「明日预演」（日期 / 月相 / 明天的任务 /
// 剩 N 天减一、塔罗复位），名片状态到期那一刻也换一帧；后天零点再重算（那时两份都过期，
// 读法会把日期换成真的、连续天数标「待续」）。
// 第 38 批 jj：在桌面上刚勾完的那行停六秒再沉下去，每个沉下去的时刻也各换一帧。

struct VelvetEntry: TimelineEntry {
    let date: Date
    let snap: VelvetSnapshot
    let art: UIImage?
}

struct VelvetProvider: TimelineProvider {
    func placeholder(in context: Context) -> VelvetEntry {
        VelvetEntry(date: Date(), snap: VelvetSnapshot(), art: nil)
    }

    func getSnapshot(in context: Context, completion: @escaping (VelvetEntry) -> Void) {
        completion(VelvetEntry(date: Date(), snap: VelvetSnapshot.read(for: Date()), art: VelvetSnapshot.tarotArt()))
    }

    func getTimeline(in context: Context, completion: @escaping (Timeline<VelvetEntry>) -> Void) {
        let now = Date()
        let cal = Calendar.current
        let midnight = cal.startOfDay(for: now.addingTimeInterval(86400))
        let snap = VelvetSnapshot.read(for: now)
        // 名片状态在今天之内到期：到点那一帧把它收掉
        let moments = (snap.sinks + [snap.statusUntil].compactMap { $0 }).filter { $0 > now && $0 < midnight }
        let dates = [now] + moments.sorted() + [midnight]
        let art = VelvetSnapshot.tarotArt()
        let entries = dates.map { VelvetEntry(date: $0, snap: VelvetSnapshot.read(for: $0), art: art) }
        // 后天零点：明日预演也过期了，重算一次（两份都过期 → 真实日期 + 待续）
        let after = cal.startOfDay(for: midnight.addingTimeInterval(86400))
        completion(Timeline(entries: entries, policy: .after(after)))
    }
}

/// 「此刻」的时间线（第 47 批 e）：每分钟一帧，一次排两个钟头，用完了再来一条；自己取天气的一次排一个钟头，每条开头取一回。
/// 一条线里日子最多换一次：快照按日子各读一遍就够，不用每帧都去拆那份 JSON。
struct VelvetMomentProvider: TimelineProvider {
    private func entry(_ at: Date, _ kept: inout [String: VelvetSnapshot]) -> VelvetEntry {
        let key = VelvetSnapshot.localDateKey(at)
        var s = kept[key] ?? VelvetSnapshot.read(for: at)
        kept[key] = s
        s.now = at
        return VelvetEntry(date: at, snap: s, art: nil)
    }

    func placeholder(in context: Context) -> VelvetEntry { VelvetEntry(date: Date(), snap: VelvetSnapshot(), art: nil) }

    func getSnapshot(in context: Context, completion: @escaping (VelvetEntry) -> Void) {
        var kept: [String: VelvetSnapshot] = [:]
        completion(entry(Date(), &kept))
    }

    func getTimeline(in context: Context, completion: @escaping (Timeline<VelvetEntry>) -> Void) {
        VelvetSky.refresh(since: VelvetSnapshot.read(for: Date()).skyAt) {
            let now = Date(), minute = (now.timeIntervalSince1970 / 60).rounded(.down) * 60
            var kept: [String: VelvetSnapshot] = [:], entries: [VelvetEntry] = []
            for i in 0..<(VelvetSky.on ? 60 : 120) {
                entries.append(self.entry(i == 0 ? now : Date(timeIntervalSince1970: minute + Double(i) * 60), &kept))
            }
            completion(Timeline(entries: entries, policy: .atEnd))
        }
    }
}

/// 「日期牌」的时间线（第 48 批 b）：没有钟，只在要换样子的时刻换一帧——换时段、影时间开关、过零点、天气放旧了。
/// 排到明天夜里；自己取天气的一个钟头后再来一条。
struct VelvetDateProvider: TimelineProvider {
    private func entry(_ at: Date) -> VelvetEntry {
        var s = VelvetSnapshot.read(for: at)
        s.now = at
        return VelvetEntry(date: at, snap: s, art: nil)
    }

    func placeholder(in context: Context) -> VelvetEntry { VelvetEntry(date: Date(), snap: VelvetSnapshot(), art: nil) }

    func getSnapshot(in context: Context, completion: @escaping (VelvetEntry) -> Void) { completion(entry(Date())) }

    func getTimeline(in context: Context, completion: @escaping (Timeline<VelvetEntry>) -> Void) {
        VelvetSky.refresh(since: VelvetSnapshot.read(for: Date()).skyAt) {
            let now = Date(), first = self.entry(now), cal = Calendar.current, d = first.snap
            var turns: [Date] = []
            for day in 0...1 {
                let zero = cal.startOfDay(for: now.addingTimeInterval(Double(day) * 86400))
                for h in Set([0, 5, 9, 12, 14, 17, 19, 22] + (d.shadowDays.isEmpty ? [] : [d.shadowFrom % 24, d.shadowTo % 24])) {
                    if let t = cal.date(bySettingHour: h, minute: 0, second: 0, of: zero) { turns.append(t) }
                }
            }
            if let at = d.skyAt { turns += [at.addingTimeInterval(d.skyStale + 1), at.addingTimeInterval(6 * 3600 + 1)] }
            let later = Array(Set(turns)).filter { $0 > now }.sorted()
            let next = VelvetSky.on ? now.addingTimeInterval(3600) : later.last ?? now.addingTimeInterval(86400)
            completion(Timeline(entries: [first] + later.map { self.entry($0) }, policy: .after(next)))
        }
    }
}

// ── 画布宿主 ─────────────────────────────────────────────────────────

/// 把某个 Face 铺进组件的整块区域。用 Canvas 而不是 SwiftUI 栈布局，
/// 是为了和安卓那套 Canvas 绘制**逐坐标对齐**（同一套「格子」，见 Pen）。
struct VelvetCanvas: View {
    let snap: VelvetSnapshot
    let art: UIImage?
    let face: (inout GraphicsContext, VelvetSnapshot, UIImage?, CGFloat, CGFloat) -> Void
    /// 读屏念的那一句（画布里的字读屏读不到）
    let spoken: String

    var body: some View {
        Canvas { ctx, size in
            face(&ctx, snap, art, size.width, size.height)
        }
        .accessibilityElement()
        .accessibilityLabel(spoken)
    }
}

/// 月历上铺的一层点击区（第 38 批 hh）：点哪天就打开哪天的记录。
/// 格子的位置和画的时候用同一份 MonthLayout，两边永远对得上；格子以外的地方照旧打开 App。
struct VelvetDayLinks: View {
    let snap: VelvetSnapshot

    private func label(_ g: MonthLayout, _ d: Int) -> String {
        var t = "\(g.month) 月 \(d) 日"
        if snap.monthMarks {
            let rec = d <= snap.monthRec.count ? snap.monthRec[d - 1] : 0, due = d <= snap.monthDue.count ? snap.monthDue[d - 1] : 0
            if d <= g.today { t += rec > 0 ? "，记了 \(rec) 条" : "，没有记录" }
            if due > 0 { t += "，\(due) 件截止" }
        }
        return t
    }

    var body: some View {
        GeometryReader { geo in
            let k = Face.unit(geo.size.width, geo.size.height)
            let g = MonthLayout(snap.mono ? .plain : Skin.kind(snap), geo.size.width / k, geo.size.height / k, snap.ymd)
            ForEach(1...g.days, id: \.self) { d in
                let c = g.cell(d)
                if let url = URL(string: String(format: "velvet://day/%04d-%02d-%02d", g.year, g.month, d)) {
                    Link(destination: url) {
                        Rectangle().fill(Color.white.opacity(0.001)).contentShape(Rectangle())
                    }
                    .frame(width: c.width * k, height: c.height * k)
                    .position(x: c.midX * k, y: c.midY * k)
                    .accessibilityLabel(label(g, d))
                }
            }
        }
    }
}

/// 容器背景铺**快照自己的底色**，而不是透明。
/// 透明的话系统会在圆角外圈露出自己的浅色底，观感就是"内容外面裹了一圈白边"。

/// 按 family 分发版式：主屏走整幅构图（自带底色），锁屏 accessoryRectangular
/// 走单色紧凑版（容器背景交给系统的毛玻璃，自己不铺底）；
/// 声明了 square 的组件在 systemSmall 用方形专属构图（不是把 4×2 挤扁）；
/// 第 5 轮加锁屏圆形（circular）与单行（inline）两种规格。
/// 主屏「色调」模式（iOS 18 起，widgetRenderingMode == .accented）：系统把画布当模板图、只认 alpha
/// （实测原样画出来是一整块白板），这时给快照打 mono 记号让 Skin 换单色板，容器背景交给系统的染色板。
struct VelvetFamilyView: View {
    @Environment(\.widgetFamily) private var family
    @Environment(\.widgetRenderingMode) private var renderingMode
    let entry: VelvetEntry
    let home: (inout GraphicsContext, VelvetSnapshot, UIImage?, CGFloat, CGFloat) -> Void
    var lock: ((inout GraphicsContext, VelvetSnapshot, UIImage?, CGFloat, CGFloat) -> Void)? = nil
    var square: ((inout GraphicsContext, VelvetSnapshot, UIImage?, CGFloat, CGFloat) -> Void)? = nil
    var circular: ((inout GraphicsContext, VelvetSnapshot, CGFloat, CGFloat) -> Void)? = nil
    var inline: ((VelvetSnapshot) -> String)? = nil
    /// 月历：再铺一层「点哪天开哪天」
    var days = false
    /// 清单：再铺一层勾选框和「撤回」（锁屏那几种不铺）
    var ticks = false
    /// 读屏念的那一句；不给就念日期、任务和连续天数
    var spoken: ((VelvetSnapshot) -> String)? = nil

    private var tinted: Bool { renderingMode == .accented }
    private var homeSnap: VelvetSnapshot {
        var s = entry.snap
        s.mono = tinted
        return s
    }
    private var homeBg: Color { tinted ? .clear : Skin.of(entry.snap).bg.color }
    private var says: String { spoken?(entry.snap) ?? Face.spoken(entry.snap) }

    var body: some View {
        if family == .accessoryRectangular, let lock {
            VelvetCanvas(snap: entry.snap, art: entry.art, face: lock, spoken: says)
                .containerBackground(for: .widget) { Color.clear }
        } else if family == .accessoryCircular, let circular {
            ZStack {
                AccessoryWidgetBackground()
                Canvas { ctx, size in circular(&ctx, entry.snap, size.width, size.height) }
            }
            .accessibilityElement()
            .accessibilityLabel(says)
            .containerBackground(for: .widget) { Color.clear }
        } else if family == .accessoryInline, let inline {
            Text(inline(entry.snap))
                .containerBackground(for: .widget) { Color.clear }
        } else if family == .systemSmall, let square {
            VelvetCanvas(snap: homeSnap, art: entry.art, face: square, spoken: says)
                .overlay { if ticks { VelvetTickButtons(snap: homeSnap, square: true) } }
                .containerBackground(for: .widget) { homeBg }
        } else if days, entry.snap.present {
            // 每天的格子要能单独点、单独念：画布本身不再当一个整体念
            VelvetCanvas(snap: homeSnap, art: entry.art, face: home, spoken: says)
                .overlay { VelvetDayLinks(snap: homeSnap) }
                .containerBackground(for: .widget) { homeBg }
        } else {
            VelvetCanvas(snap: homeSnap, art: entry.art, face: home, spoken: says)
                .overlay { if ticks { VelvetTickButtons(snap: homeSnap, square: false) } }
                .containerBackground(for: .widget) { homeBg }
        }
    }
}

// ── 七个组件 ─────────────────────────────────────────────────────────

struct VelvetDailyWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "VelvetDaily", provider: VelvetProvider()) { entry in
            VelvetFamilyView(entry: entry, home: Face.daily, lock: Face.lockDaily)
        }
        .configurationDisplayName("今日")
        .description("今日塔罗、日期、任务进度与记录热力。")
        // accessoryRectangular = 锁屏扁条，iOS 上最接近安卓 4×1 的形态
        .supportedFamilies([.systemMedium, .accessoryRectangular])
        // 关掉 iOS 17 起的默认内容边距：我们的 Face 自己画满整块（含底色），
        // 留着系统边距就会在圆角内再套一圈白边，画面缩成"卡中卡"
        .contentMarginsDisabled()
    }
}

struct VelvetJourneyWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "VelvetJourney", provider: VelvetProvider()) { entry in
            VelvetFamilyView(entry: entry, home: Face.journey, lock: Face.lockJourney,
                             circular: Face.circularJourney)
        }
        .configurationDisplayName("征途")
        .description("连续天数、月相、塔罗与宣告卡进度。")
        // 圆形（第 5 轮）：宣告卡倒计时，没有卡就是连续天数
        .supportedFamilies([.systemMedium, .accessoryRectangular, .accessoryCircular])
        // 关掉 iOS 17 起的默认内容边距：我们的 Face 自己画满整块（含底色），
        // 留着系统边距就会在圆角内再套一圈白边，画面缩成"卡中卡"
        .contentMarginsDisabled()
    }
}

struct VelvetAgendaWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "VelvetAgenda", provider: VelvetProvider()) { entry in
            VelvetFamilyView(entry: entry, home: Face.agenda, lock: Face.lockAgenda,
                             square: Face.agendaSquare, circular: Face.circularAgenda, inline: Face.inlineAgenda, ticks: true,
                             spoken: { Face.spoken($0, streak: false) })
        }
        .configurationDisplayName("清单")
        // 隐私口径：这是唯一显示任务标题的组件，描述里写明，加不加由用户自己决定
        .description("未完成任务、完成进度与 BIG DEAL 倒计时，点左边的框直接勾（会显示任务标题）。")
        // 圆形 = 今日任务仪表；单行 = 最紧的一件事（第 5 轮）；大号（第 38 批 jj）和中号同一张纸，拉高多放几条
        .supportedFamilies([.systemSmall, .systemMedium, .systemLarge, .accessoryRectangular, .accessoryCircular, .accessoryInline])
        // 关掉 iOS 17 起的默认内容边距：我们的 Face 自己画满整块（含底色），
        // 留着系统边距就会在圆角内再套一圈白边，画面缩成"卡中卡"
        .contentMarginsDisabled()
    }
}

struct VelvetTarotWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "VelvetTarot", provider: VelvetProvider()) { entry in
            // 只有 systemSmall；走 FamilyView 是为了同一份「色调模式」处理
            VelvetFamilyView(entry: entry, home: Face.tarot, spoken: { Face.spoken($0, tarot: true) })
        }
        .configurationDisplayName("牌与月")
        .description("今日塔罗牌面与月相读数。")
        .supportedFamilies([.systemSmall])
        .contentMarginsDisabled()
    }
}

struct VelvetCalendarWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "VelvetCalendar", provider: VelvetProvider()) { entry in
            // 中号 = 左列读数 + 右边日历；大号 = 顶上一条读数 + 整幅日历（MonthLayout 按宽高挑构图）
            VelvetFamilyView(entry: entry, home: Face.calendar, days: true)
        }
        .configurationDisplayName("月历")
        // 隐私口径：只有数字（哪天记了几条、哪天有截止），描述里写明不显示标题
        .description("本月日历、每天的记录与截止日标记，点哪天看哪天（只有数字，不显示标题）。")
        .supportedFamilies([.systemMedium, .systemLarge])
        .contentMarginsDisabled()
    }
}

struct VelvetMomentWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "VelvetMoment", provider: VelvetMomentProvider()) { entry in
            VelvetFamilyView(entry: entry, home: Face.moment, square: Face.momentSquare, spoken: Face.spokenMoment)
        }
        .configurationDisplayName("此刻")
        .description("时间、日期、天气或月相，和首页右上角那块一个样。")
        .supportedFamilies([.systemSmall, .systemMedium])
        .contentMarginsDisabled()
    }
}

/// 安卓那块是透明底；iPhone 的组件一定有圆角框，就把框当成屏幕的右上角来画（VelvetDateFace）
struct VelvetDateWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "VelvetDate", provider: VelvetDateProvider()) { entry in
            VelvetFamilyView(entry: entry, home: Face.date, square: Face.dateSquare, spoken: Face.spokenDate)
        }
        .configurationDisplayName("日期牌")
        .description("日期、星期、时段、天气或月相，和首页右上角那块一格不差。")
        .supportedFamilies([.systemSmall, .systemMedium])
        .contentMarginsDisabled()
    }
}

@main
struct VelvetWidgetBundle: WidgetBundle {
    var body: some Widget {
        VelvetDailyWidget()
        VelvetJourneyWidget()
        VelvetAgendaWidget()
        VelvetTarotWidget()
        VelvetCalendarWidget()
        VelvetMomentWidget()
        VelvetDateWidget()
    }
}
