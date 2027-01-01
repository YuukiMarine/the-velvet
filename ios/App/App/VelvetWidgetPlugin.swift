import Foundation
import Capacitor
import WidgetKit

/// 小组件快照通道的 iOS 侧（对位安卓的 VelvetWidgetPlugin.java）。
///
/// 网页侧 `pushWidgetSnapshot()` 调 `VelvetWidget.push({json})`，这里负责：
///   ① 把 JSON 落进 App Group 的 UserDefaults（组件进程能读的唯一地方）；
///   ② 把当日牌面图从 App 包里拷一份进共享容器 —— 组件扩展有自己的 bundle，
///      读不到主 App 的 public/ 目录，而把 22 张牌全打进扩展又太胖，
///      所以只搬"今天这一张"（用 App 现在那套牌面，第 38 批 hh）；
///   ③ reloadAllTimelines() 催系统重画。
///
/// 第 38 批 jj：清单能在桌面上勾了，勾的那几下由这里交给网页（见 VelvetTicks）：
///   · ticks —— 还没算进 App 的那几下；settleTicks —— 这几下算好了；等下一份快照推来再真正删掉；
///   · placed —— 桌面上摆着能勾的清单没有。到点的提醒是早就排好的，桌面上勾了也改不了它，摆着的话就别在里面写死件数。
///
/// 任何一步失败都只记日志不抛：小组件是锦上添花，不该让正常使用路径出错。
@objc(VelvetWidgetPlugin)
public class VelvetWidgetPlugin: CAPPlugin {

    static let appGroup = "group.com.pgt.app"
    static let snapshotKey = "velvet_widget_snapshot"
    static let tarotFile = "tarot_current.webp"

    @objc func push(_ call: CAPPluginCall) {
        guard let json = call.getString("json") else {
            call.reject("missing json")
            return
        }
        guard let defaults = UserDefaults(suiteName: Self.appGroup) else {
            // App Group 没配好（entitlement 缺失）——不拦网页侧，静默成功
            NSLog("[velvet] App Group 不可用，跳过组件快照")
            call.resolve()
            return
        }
        defaults.set(json, forKey: Self.snapshotKey)
        VelvetTicks.clear() // 网页算过的那几下，都在这份新快照里了
        copyTarotArt(from: json)
        if #available(iOS 14.0, *) {
            WidgetCenter.shared.reloadAllTimelines()
        }
        call.resolve()
    }

    @objc func ticks(_ call: CAPPluginCall) {
        call.resolve(["ticks": VelvetTicks.forWeb])
    }

    @objc func settleTicks(_ call: CAPPluginCall) {
        VelvetTicks.settle(call.getArray("ids", String.self) ?? [])
        call.resolve()
    }

    @objc func placed(_ call: CAPPluginCall) {
        WidgetCenter.shared.getCurrentConfigurations { found in
            let mine = ((try? found.get()) ?? []).filter { $0.kind == "VelvetAgenda" }
            call.resolve(["agenda": mine.contains { [.systemSmall, .systemMedium, .systemLarge].contains($0.family) }])
        }
    }

    /// 桌面上摆着哪几块（第 48 批 b：设置里「桌面小组件」那一页）。iPhone 不让 App 自己放，pin 永远是 false
    @objc func desk(_ call: CAPPluginCall) {
        let names = ["VelvetDaily": "daily", "VelvetTarot": "tarot", "VelvetJourney": "journey", "VelvetAgenda": "agenda", "VelvetCalendar": "calendar", "VelvetMoment": "moment", "VelvetDate": "date"]
        WidgetCenter.shared.getCurrentConfigurations { found in
            var on: [String: Int] = [:]
            for w in (try? found.get()) ?? [] { if let n = names[w.kind] { on[n, default: 0] += 1 } }
            call.resolve(["on": on, "pin": false])
        }
    }

    @objc func pin(_ call: CAPPluginCall) { call.resolve(["asked": false]) }

    /// 小组件自己取天气的单子（见 VelvetSky）；plan 为空 = 不取了
    @objc func sky(_ call: CAPPluginCall) {
        if VelvetSky.setPlan(call.getString("plan"), again: call.getBool("again") ?? false) { WidgetCenter.shared.reloadAllTimelines() }
        call.resolve()
    }

    /// 自己取到的那一份，和上一次没取到是为什么
    @objc func skyState(_ call: CAPPluginCall) {
        call.resolve(["on": VelvetSky.on, "own": VelvetSky.own ?? NSNull(), "fail": VelvetSky.fail ?? NSNull()])
    }

    /// 从快照里取出 tarot.id 和 tarotSet，把那一套里的这张牌拷进共享容器。
    /// 牌和套都没变就不重拷（每次 loadData 都写一次文件没必要）。
    private func copyTarotArt(from json: String) {
        guard
            let data = json.data(using: .utf8),
            let o = (try? JSONSerialization.jsonObject(with: data)) as? [String: Any],
            let dir = FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: Self.appGroup)
        else { return }

        let dest = dir.appendingPathComponent(Self.tarotFile)
        let marker = UserDefaults(suiteName: Self.appGroup)
        let tarot = o["tarot"] as? [String: Any]
        let id = tarot?["id"] as? String

        // 哪一套牌面（跟着皮肤走，自定义主题可以自己挑）；旧网页包没有这个字段，按 p3
        let wanted = o["tarotSet"] as? String ?? ""
        let deck = ["p3", "p4", "p5"].contains(wanted) ? wanted : "p3"

        guard let id = id, !id.isEmpty else {
            // 今天还没抽：清掉旧图，免得组件画着昨天的牌
            try? FileManager.default.removeItem(at: dest)
            marker?.removeObject(forKey: "velvet_widget_tarot_id")
            return
        }
        let mark = deck + "/" + id
        if marker?.string(forKey: "velvet_widget_tarot_id") == mark,
           FileManager.default.fileExists(atPath: dest.path) {
            return
        }
        // 牌面随 Web 构建打进 App 包的 public/tarot/<p3|p4|p5>/<id>.webp
        guard let src = Bundle.main.url(forResource: id, withExtension: "webp",
                                        subdirectory: "public/tarot/" + deck) else {
            // 这张牌没有图：清掉旧图，组件会画牌背
            try? FileManager.default.removeItem(at: dest)
            marker?.removeObject(forKey: "velvet_widget_tarot_id")
            return
        }
        do {
            if FileManager.default.fileExists(atPath: dest.path) {
                try FileManager.default.removeItem(at: dest)
            }
            try FileManager.default.copyItem(at: src, to: dest)
            marker?.set(mark, forKey: "velvet_widget_tarot_id")
        } catch {
            NSLog("[velvet] 牌面拷贝失败: \(error)")
        }
    }
}
