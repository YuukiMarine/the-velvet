import Foundation
import SwiftUI

/// App Group 标识：主 App 写、组件读，两边必须一致。
/// 改这里的话，两个 target 的 .entitlements 与开发者后台的 App Group 都要跟着改。
let kVelvetAppGroup = "group.com.pgt.app"
let kVelvetSnapshotKey = "velvet_widget_snapshot"
/// 当日牌面图在共享容器里的文件名（主 App 推快照时顺带拷进来，见 VelvetWidgetPlugin）
let kVelvetTarotFile = "tarot_current.webp"
/// 组件这一版认得的快照结构；比它新的字段一律当缺失处理（缺什么画什么）
let kVelvetSnapshotVersion = 2

/// 「清单」组件的一行未完成任务（V2.7）
struct VelvetAgendaItem {
    /// 任务编号（第 38 批 jj）：旧快照没有，就不能在桌面上勾
    var id = ""
    var title = ""
    /// App 内「⭐ 重要」旗标——行首的小记号换成这套皮肤的星
    var important = false
    /// 计次任务的当前值 / 目标值（单次任务恒 0/1，组件不画）
    var count = 0
    var target = 1
    /// 截止日（v2）：距截止几天（0=今天截止，负=已逾期）；nil = 没设截止日
    var daysLeft: Int?
    /// 做完就收走的（不重复）
    var once = false
    /// 长期任务：count 是所有天加起来的
    var longTerm = false
    /// 一起进步：和谁、Ta 做完没有；Ta 今天催过
    var with = ""
    var nudged = false
    /// 刚在桌面上勾完的：划掉，停几秒
    var ticked = false
    /// 计次的刚加了一次、还没满
    var bumped = false
    /// 今天在桌面上最近一次勾它：编号（撤回用）和时刻（毫秒）；没勾过 = nil
    var tick: String?
    var tickAt: Int64 = 0

    /// 刚在桌面上勾过、还能撤回
    var fresh: Bool { ticked || bumped }
}

/// 最紧迫的一件 BIG DEAL（未收官里截止日最近的）
struct VelvetAgendaDeal {
    var title = ""
    var done = 0        // 步骤进度
    var total = 0
    var daysLeft: Int?  // 距截止几天（0=今天截止，负=已过期）；nil = 没设截止日
    var timeUsed: Int?  // 倒计时进度 0-100：立项→截止已流逝比例；nil = 没设截止日
}

/// 名片状态（v2）：预设 emoji + 两三个字，24 小时后过期
struct VelvetStatus {
    var emoji = ""
    var label = ""
    var until = Date.distantPast
}

/// 一起进步（v2）：今天最该提醒的那份约定
struct VelvetPact {
    var partner = ""
    var title = ""
    /// nudged=对方催你了；partnerDone=对方已完成、你还没；mineDone=你完成了在等对方；both=都完成；none=都没动
    var state = "none"

    /// 一句话状态（组件文案）
    var line: String {
        switch state {
        case "nudged": return "\(partner) 催你了"
        case "partnerDone": return "\(partner) 已完成"
        case "mineDone": return "等 \(partner)"
        case "both": return "今天已同步"
        default: return "与 \(partner) 一起"
        }
    }
}

/// 快照的 iOS 侧读法（对位 Android 的 VelvetSnapshot.java）。
///
/// 全部字段都当作"可能缺失"来读——快照是跨进程、跨版本的数据：用户可能刚升级
/// App 但组件进程还拿着旧结构，也可能装了组件却从没打开过 App。任何一个字段解析
/// 失败都不该让整块组件变成"加载失败"，缺什么画什么。
///
/// v2（第 5 轮）：快照里带一份「明日预演」`next`。`read(for:)` 按那一刻的本地日期在今天 /
/// 明天之间挑；两份都过期就把最后一份留着，只换成真实日期、塔罗复位、连续天数标「待续」。
///
/// 第 38 批 jj：清单能在桌面上勾了。再往后几天的清单也写在快照里（`ahead`），几天没开 App 也是那天该做的事；
/// 勾了、还没算进 App 的（VelvetTicks）在 `read(for:)` 里叠上去——所有小组件都从这里读，看到的数是同一个。
struct VelvetSnapshot {
    var present = false          // 有没有读到快照本体（没有 = 引导用户先打开一次 App）
    var version = 1
    /// 这份读数对应的本地日期（YYYY-MM-DD）
    var dateKey = ""
    /// 两份都过期：内容是最后一份的，日期块已换成真实日期
    var stale = false
    var day = "--"
    var monthEn = ""
    var weekdayEn = ""

    var tarotId: String?
    var tarotName: String?       // nil = 今天还没抽
    var tarotRoman = ""
    var tarotReversed = false

    var todosDone = 0
    var todosTotal = 0

    var moonName = ""
    var moonIllum: Double = 0
    var moonPhase: Double = 0

    var heat: [Int] = []

    var cardTitle: String?       // nil = 没有在途宣告卡
    var cardPercent = 0
    var cardDaysLeft: Int?       // 距宣告卡目标日几天（0=今天，负=已过）；nil = 卡没设目标日
    /// 卡的类型（v2）：deadline = 纯倒计时（直接读「剩 N 天」）；todos / both 按完成度
    var cardMode = "both"

    var streak = 0
    /// 连续天数「待续」：明日预演 / 两份都过期时——那时今天还没记录，链是否续上要看用户今天记不记
    var streakPending = false
    var levels: [Int] = []
    var maxLevel = 5

    var fortuneLabel: String?
    var fortuneAccent = Ink(0xd4af37)

    /// 「清单」组件（V2.7）：未完成任务明细 + BIG DEAL。
    /// agendaLeft = 未完成总数（可能多于 agendaItems 长度，抬头写「还剩 N 件」用；刚勾完还停在原地的不算）。
    var agendaItems: [VelvetAgendaItem] = []
    var agendaLeft = 0
    /// 今天做完的名字，刚做完的在前：纸上还有空行时排在没做完的下面（第 38 批 jj）
    var agendaDone: [String] = []
    var agendaDeal: VelvetAgendaDeal?
    /// 快照里没有这一天的清单（装上后还没打开过 App，或者一周没开了）：请人打开一次，不能画成「今天没有安排」
    var agendaKnown = false
    /// 清单正好是这一天的（不是拿更早的顶着）
    var listed = false
    /// 刚勾的还停在原地：到这几个时刻要各换一帧
    var sinks: [Date] = []
    /// 今天在桌面上勾完了几件
    var tickedDone = 0

    /// 「月历」组件（第 38 批 g）：这份读数所在自然月的按日数字，下标 0 = 1 号。
    /// monthRec = 当天记录条数；monthDue = 当天截止的任务数。只有数字，不带任何标题。
    /// monthYm = 这些数字属于哪个月（YYYY-MM）：两份读数都过期时日期会被换成真实日期，
    /// 月份对不上就不能再拿来标格子（见 monthMarks）。
    var monthYm = ""
    var monthRec: [Int] = []
    var monthDue: [Int] = []
    /// 那天拿的点数占这个月最高那天的百分之几；哪几天有要紧的记录（几号）。旧快照没有这两样（第 47 批 e）
    var monthShare: [Int] = [], monthStar: [Int] = []
    /// 快照里有没有 month 字段（升级后还没打开过 App 的旧快照没有：月历只画日期，不标记录与截止）
    var monthKnown = false

    var status: VelvetStatus?
    var pact: VelvetPact?

    var dark = false

    /// 天气（第 47 批 e）：App 上一次取到的。首页那块点成「月相」的、没配天气的是 nil；skyAt = 什么时候取的
    var skyIcon: String?, skyText = "", skyTemp = 0, skyAt: Date?
    /// 放多久算旧：要写明是几点的
    var skyStale: TimeInterval = 3600
    /// 影时间：周几（0 = 周日）、几点到几点。空 = 没开
    var shadowDays: [Int] = [], shadowFrom = 20, shadowTo = 7
    /// 「此刻」要画哪一刻（时间线每分钟一帧，不来自快照本身）
    var now = Date()
    var channel = "neutral"
    /// App 现在用的皮肤（第 38 批 hh）：blue / pink / yellow / red / custom；旧快照没有这个字段
    var skin = ""
    /// 牌面用的是哪一套图：p3 / p4 / p5（图由主 App 拷好，这里只用来决定裁多少边）
    var tarotSet = "p3"
    /// 自定义皮肤的那个强调色
    var accent = Ink(0x6366f1)
    /// 主屏「色调」模式（视图层按 widgetRenderingMode 打的记号，不来自快照本身）：Skin.of 据此换单色板
    var mono = false

    /// 皮肤：旧快照只写了频道，粉色混在 p3 里认不出来，先按蓝的画，打开一次 App 就对了
    var skinName: String {
        if !skin.isEmpty { return skin }
        switch channel {
        case "p4": return "yellow"
        case "p5": return "red"
        case "p3": return "blue"
        default: return "custom"
        }
    }

    /// 任务数是 0 的时候说什么
    var nothing: String { agendaKnown || !present ? "今天没有安排" : "打开一次 App" }

    /// 还没做完的（锁屏上只列这些，刚勾完的不占地方）
    var openItems: [VelvetAgendaItem] { agendaItems.filter { !$0.ticked } }

    /// 今天抽过牌没有
    var drawn: Bool { !(tarotName ?? "").isEmpty }

    /// 有没有在途的宣告卡
    var hasCard: Bool { !(cardTitle ?? "").isEmpty }

    /// 名片状态的到期时刻（时间线要在这一刻换帧）
    var statusUntil: Date? { status?.until }

    /// 月历的按日数字还对得上这一帧的月份吗（旧快照没有 / 跨月之后的过期快照对不上）
    var monthMarks: Bool { monthKnown && monthYm.count == 7 && dateKey.hasPrefix(monthYm) }

    /// 这份读数的（年, 月 1-12, 日）；dateKey 读不出来就用当下的日期
    var ymd: (y: Int, m: Int, d: Int) {
        let parts = dateKey.split(separator: "-").compactMap { Int($0) }
        if parts.count == 3 { return (parts[0], parts[1], parts[2]) }
        let c = Calendar.current.dateComponents([.year, .month, .day], from: Date())
        return (c.year ?? 2000, c.month ?? 1, c.day ?? 1)
    }

    static func ms(_ date: Date) -> Int64 { Int64((date.timeIntervalSince1970 * 1000).rounded()) }

    // ── 日期工具（与 Web 端 toLocalDateKey 同口径：本地日历日） ──

    static func localDateKey(_ date: Date) -> String {
        let f = DateFormatter()
        f.calendar = Calendar.current
        f.timeZone = TimeZone.current
        f.locale = Locale(identifier: "en_US_POSIX")
        f.dateFormat = "yyyy-MM-dd"
        return f.string(from: date)
    }

    private static func enPart(_ date: Date, _ fmt: String) -> String {
        let f = DateFormatter()
        f.calendar = Calendar.current
        f.timeZone = TimeZone.current
        f.locale = Locale(identifier: "en_US_POSIX")
        f.dateFormat = fmt
        return f.string(from: date).uppercased()
    }

    /// 从 App Group 读，按 `date` 那一刻的本地日期挑今天 / 明天那份。任何一步失败都回落到 present=false。
    static func read(for date: Date = Date()) -> VelvetSnapshot {
        var s = VelvetSnapshot()
        guard
            let defaults = UserDefaults(suiteName: kVelvetAppGroup),
            let json = defaults.string(forKey: kVelvetSnapshotKey),
            let data = json.data(using: .utf8),
            let o = (try? JSONSerialization.jsonObject(with: data)) as? [String: Any]
        else { return s }

        s.present = true
        s.version = o["v"] as? Int ?? 1
        let key = localDateKey(date)

        var today = VelvetSnapshot()
        today.present = true
        parseDay(o, into: &today)
        var chosen = today
        var next: VelvetSnapshot?
        if let n = o["next"] as? [String: Any] {
            var v = VelvetSnapshot()
            v.present = true
            parseDay(n, into: &v)
            next = v
        }

        if today.dateKey == key {
            chosen = today
            chosen.listed = true
        } else if let n = next, n.dateKey == key {
            // 零点过了：换成预演那份（明天还没抽塔罗、任务进度从零起；连续天数要看今天记不记）
            chosen = n
            chosen.listed = true
            chosen.streakPending = true
        } else {
            // 两份都过期：内容留着，日期换成真的，塔罗复位，连续天数「待续」
            chosen = next ?? today
            chosen.stale = true
            chosen.dateKey = key
            chosen.day = String(format: "%02d", Calendar.current.component(.day, from: date))
            chosen.monthEn = enPart(date, "MMM")
            chosen.weekdayEn = enPart(date, "EEE")
            chosen.tarotId = nil
            chosen.tarotName = nil
            chosen.tarotRoman = ""
            chosen.tarotReversed = false
            chosen.fortuneLabel = nil
            chosen.streakPending = true
            // 清单另有往后几天的；都用完了（一周没开过 App）就空着，别拿旧的顶。老版本写的快照没有这一项，照旧顶着
            if let ahead = o["ahead"] as? [[String: Any]] {
                chosen.noList()
                if let d = ahead.first(where: { $0["dateKey"] as? String == key }) {
                    parseList(d, into: &chosen)
                    chosen.listed = true
                }
            }
        }
        if chosen.listed { chosen.lay(o, VelvetTicks.all(), ms(date)) }

        // 整份共用的字段
        chosen.present = true
        chosen.version = s.version
        chosen.maxLevel = max(1, o["maxLevel"] as? Int ?? 5)
        if let lv = o["levels"] as? [Int] { chosen.levels = lv }
        chosen.dark = o["dark"] as? Bool ?? false
        // 天气有两份：App 取的，和组件自己取的（第 48 批 b）。挑新的那份
        if VelvetSky.on { chosen.skyStale = 7200 }
        for sky in [o["sky"] as? [String: Any], VelvetSky.own].compactMap({ $0 }) {
            guard let icon = sky["icon"] as? String, let at = (sky["at"] as? NSNumber)?.doubleValue else { continue }
            let when = Date(timeIntervalSince1970: at / 1000)
            if let kept = chosen.skyAt, kept >= when { continue }
            chosen.skyIcon = icon
            chosen.skyText = sky["text"] as? String ?? ""
            chosen.skyTemp = (sky["temp"] as? NSNumber)?.intValue ?? 0
            chosen.skyAt = when
        }
        if let sh = o["shadow"] as? [String: Any] {
            chosen.shadowDays = ints(sh["days"])
            chosen.shadowFrom = (sh["from"] as? NSNumber)?.intValue ?? 20
            chosen.shadowTo = (sh["to"] as? NSNumber)?.intValue ?? 7
        }
        chosen.channel = o["channel"] as? String ?? "neutral"
        chosen.skin = o["skin"] as? String ?? ""
        chosen.tarotSet = o["tarotSet"] as? String ?? "p3"
        if let a = o["accent"] as? String, let col = Ink(hex: a) { chosen.accent = col }
        if let st = o["status"] as? [String: Any] {
            var v = VelvetStatus()
            v.emoji = st["emoji"] as? String ?? ""
            v.label = st["label"] as? String ?? ""
            if let ms = st["until"] as? Double { v.until = Date(timeIntervalSince1970: ms / 1000) }
            // 到期就不挂了（时间线在到期那一刻会切一帧）
            if !v.label.isEmpty, v.until > date { chosen.status = v }
        }
        // 一起进步的状态是「今天」的：明日预演 / 过期时说不准，不挂
        if !chosen.stale, chosen.dateKey == today.dateKey, let p = o["pact"] as? [String: Any] {
            var v = VelvetPact()
            v.partner = p["partner"] as? String ?? ""
            v.title = p["title"] as? String ?? ""
            v.state = p["state"] as? String ?? "none"
            if !v.partner.isEmpty { chosen.pact = v }
        }
        return chosen
    }

    // ── 桌面上勾的（第 38 批 jj，和安卓的 VelvetSnapshot.java 一条一条对着写） ──

    /// 在桌面上刚勾的，在原地停这么久再沉下去：这几秒里能撤回
    private static let linger: Int64 = 6000

    private mutating func noList() {
        todosDone = 0; todosTotal = 0; agendaLeft = 0
        agendaItems = []; agendaDone = []; agendaDeal = nil
        agendaKnown = false
    }

    /// 快照里某一天的清单
    private static func listOf(_ day: [String: Any]) -> [[String: Any]] {
        (day["agenda"] as? [String: Any])?["items"] as? [[String: Any]] ?? []
    }

    /// 快照里那一天、那条任务做了几次（那天的清单里没有它就是 0）
    private static func count(_ root: [String: Any], _ day: String, _ todo: String) -> Int {
        let days = [root] + [root["next"] as? [String: Any] ?? [:]] + (root["ahead"] as? [[String: Any]] ?? [])
        for d in days where d["dateKey"] as? String == day {
            if let it = listOf(d).first(where: { $0["id"] as? String == todo }) { return it["count"] as? Int ?? 0 }
        }
        return 0
    }

    /// 这条现在能不能再勾一下
    func canTick(_ todo: String) -> Bool {
        listed && !todo.isEmpty && agendaItems.contains { $0.id == todo && $0.count < $0.target }
    }

    /// 把勾了、还没算进 App 的叠上来。已经数进这份快照的（root.ticked）跳过。
    /// 今天勾的：加一次，满了就是做完；刚勾的在原地停几秒，之后沉到「做完的」里。
    /// 前几天勾的：每天重来的不相干；做完就收走的、长期任务做满了的，今天不该再出现。
    private mutating func lay(_ root: [String: Any], _ ticks: [VelvetTick], _ now: Int64) {
        guard !ticks.isEmpty, agendaKnown else { return }
        let counted = Set(root["ticked"] as? [String] ?? [])
        var items = agendaItems, gone = Set<String>(), onDay: [String: Int] = [:]
        for t in ticks where t.day <= dateKey && !counted.contains(t.id) {
            guard let i = items.firstIndex(where: { $0.id == t.todo }) else { continue }
            if t.day == dateKey {
                if items[i].count >= items[i].target { continue } // 满了的（另一台设备上也做了）：多出来的那下不算
                items[i].count += 1
                items[i].tick = t.id
                items[i].tickAt = t.at
                continue
            }
            var had = 0
            if items[i].longTerm {
                items[i].count += 1
                had = items[i].count
            } else if items[i].once {
                let k = t.day + t.todo
                had = (onDay[k] ?? Self.count(root, t.day, t.todo)) + 1
                onDay[k] = had
            } else { continue }
            if had >= items[i].target, gone.insert(t.todo).inserted { todosTotal -= 1; agendaLeft -= 1 }
        }

        var stay: [VelvetAgendaItem] = [], sunk: [VelvetAgendaItem] = []
        for var it in items where !gone.contains(it.id) {
            let full = it.tick != nil && it.count >= it.target
            if full { tickedDone += 1; todosDone += 1; agendaLeft -= 1 }
            if it.tick != nil, now >= it.tickAt, now - it.tickAt < Self.linger {
                sinks.append(Date(timeIntervalSince1970: Double(it.tickAt + Self.linger) / 1000))
                it.ticked = full
                it.bumped = !full
            } else if full {
                sunk.append(it)
                continue
            }
            stay.append(it)
        }
        sinks.sort()
        agendaItems = stay
        agendaLeft = max(0, agendaLeft)
        agendaDone = sunk.sorted { $0.tickAt > $1.tickAt }.map(\.title) + agendaDone

        if stale { return } // 隔了好几天的：中间断没断说不准，照旧写「待续」
        // 勾完一件就是那天记了一笔：连续天数、热力条、月历都跟着走，和打开 App 之后的数一样
        if streakPending { // 过了零点、还没开过 App：昨天那些也没数进来
            let n = Self.done(root, ticks, counted)
            if n > 0, (root["heat"] as? [Int])?.last ?? 0 == 0 { streak = (root["streak"] as? Int ?? 0) + 1 }
            lit(1, n)
        }
        if tickedDone > 0 {
            if heat.last ?? 0 == 0 { streak += 1 }
            streakPending = false
            lit(0, tickedDone)
        }
    }

    /// 那一天光靠桌面上勾的，做完了几件
    private static func done(_ day: [String: Any], _ ticks: [VelvetTick], _ counted: Set<String>) -> Int {
        let key = day["dateKey"] as? String ?? ""
        return listOf(day).filter { it in
            let more = ticks.filter { $0.day == key && $0.todo == it["id"] as? String && !counted.contains($0.id) }.count
            return more > 0 && (it["count"] as? Int ?? 0) + more >= (it["target"] as? Int ?? 1)
        }.count
    }

    /// 往前第 back 天多记了 n 条
    private mutating func lit(_ back: Int, _ n: Int) {
        if heat.count > back { heat[heat.count - 1 - back] += n }
        let at = ymd.d - 1 - back
        if monthMarks, monthRec.indices.contains(at) { monthRec[at] += n }
    }

    /// 一天的读数（今天与 next 同一形状）
    private static func parseDay(_ o: [String: Any], into s: inout VelvetSnapshot) {
        s.dateKey = o["dateKey"] as? String ?? ""
        s.day = o["day"] as? String ?? "--"
        s.monthEn = o["monthEn"] as? String ?? ""
        s.weekdayEn = o["weekdayEn"] as? String ?? ""

        if let t = o["tarot"] as? [String: Any] {
            s.tarotId = t["id"] as? String
            s.tarotName = t["name"] as? String
            s.tarotRoman = t["roman"] as? String ?? ""
            s.tarotReversed = t["reversed"] as? Bool ?? false
        }
        parseList(o, into: &s)
        if let m = o["moon"] as? [String: Any] {
            s.moonName = m["name"] as? String ?? ""
            s.moonIllum = m["illum"] as? Double ?? 0
            s.moonPhase = m["phase"] as? Double ?? 0
        }
        if let h = o["heat"] as? [Int] { s.heat = h }
        s.streak = o["streak"] as? Int ?? 0
        if let f = o["fortune"] as? [String: Any] {
            s.fortuneLabel = f["label"] as? String
            if let a = f["accent"] as? String, let col = Ink(hex: a) { s.fortuneAccent = col }
        }
        if let mo = o["month"] as? [String: Any] {
            s.monthKnown = true
            s.monthYm = mo["ym"] as? String ?? ""
            s.monthRec = ints(mo["rec"])
            s.monthDue = ints(mo["due"])
            s.monthShare = ints(mo["share"])
            s.monthStar = ints(mo["star"])
        }
    }

    /// 一天的清单、分数和宣告卡（往后几天的只有这几样）
    private static func parseList(_ o: [String: Any], into s: inout VelvetSnapshot) {
        if let td = o["todos"] as? [String: Any] {
            s.todosDone = td["done"] as? Int ?? 0
            s.todosTotal = td["total"] as? Int ?? 0
        }
        if let c = o["card"] as? [String: Any] {
            s.cardTitle = c["title"] as? String
            s.cardPercent = c["percent"] as? Int ?? 0
            s.cardDaysLeft = c["daysLeft"] as? Int   // JSON null → NSNull → 自然落到 nil
            s.cardMode = c["mode"] as? String ?? "both"
        }
        if let ag = o["agenda"] as? [String: Any] {
            s.agendaKnown = true
            if let arr = ag["items"] as? [[String: Any]] {
                s.agendaItems = arr.map { it in
                    var v = VelvetAgendaItem()
                    v.id = it["id"] as? String ?? ""
                    v.title = it["title"] as? String ?? ""
                    v.important = it["important"] as? Bool ?? false
                    v.count = it["count"] as? Int ?? 0
                    v.target = max(1, it["target"] as? Int ?? 1)
                    v.daysLeft = it["daysLeft"] as? Int
                    v.once = it["once"] as? Bool ?? false
                    v.longTerm = it["long"] as? Bool ?? false
                    v.with = it["with"] as? String ?? ""
                    v.nudged = it["nudged"] as? Bool ?? false
                    return v
                }
            }
            s.agendaLeft = max(ag["left"] as? Int ?? 0, s.agendaItems.count)
            s.agendaDone = ag["done"] as? [String] ?? []
            if let d = ag["deal"] as? [String: Any] {
                var v = VelvetAgendaDeal()
                v.title = d["title"] as? String ?? ""
                v.done = d["done"] as? Int ?? 0
                v.total = d["total"] as? Int ?? 0
                v.daysLeft = d["daysLeft"] as? Int   // JSON null → NSNull → as? Int 自然落到 nil
                v.timeUsed = d["timeUsed"] as? Int
                s.agendaDeal = v
            }
        }
    }

    /// 数字数组：不是数字的当 0，负数夹到 0（一格脏数据不该让整个月画不出来）
    private static func ints(_ any: Any?) -> [Int] {
        guard let arr = any as? [Any] else { return [] }
        return arr.map { max(0, ($0 as? NSNumber)?.intValue ?? 0) }
    }

    /// 当日牌面图（主 App 拷进共享容器的那张）。没抽、没拷成 → nil，调用方画牌背。
    static func tarotArt() -> UIImage? {
        guard
            let dir = FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: kVelvetAppGroup)
        else { return nil }
        let url = dir.appendingPathComponent(kVelvetTarotFile)
        guard let data = try? Data(contentsOf: url) else { return nil }
        return UIImage(data: data)
    }

    // ── 文案小工具（各 Face 共用） ──

    /// 截止日标签：nil = 没截止日。compact=true 省掉空格（锁屏）
    static func deadlineTag(_ d: Int?, compact: Bool = false) -> String? {
        guard let d = d else { return nil }
        if d < 0 { return "已逾期" }
        if d == 0 { return "今天截止" }
        return compact ? "剩\(d)天" : "剩 \(d) 天"
    }

    /// 连续天数的数字（待续时给「待续」）
    var streakText: String { streakPending ? "待续" : String(streak) }
}
