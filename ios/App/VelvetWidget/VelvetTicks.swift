import Foundation

/// 在桌面「清单」上勾的一下，还没算进 App（第 38 批 jj）
struct VelvetTick {
    var id = "", todo = "", day = ""
    /// 几点勾的（毫秒）
    var at: Int64 = 0
    /// 网页算过了，等新快照来了就删
    var ok = false
}

/// 对位安卓的 TickBox.java。两个 target 都带着它：组件往里写，主 App 取走。
///
/// 点数、连续天数、一起进步打卡都只有网页那边会算，这里只管收着：勾了哪条、几点勾的；桌面上的数字由 VelvetSnapshot 把它们叠上去。
/// 网页打开后一下一下地算，算完一下回一声（settle），等它推来一份已经数进去的新快照才真正删掉（clear），桌面上不会先掉回去再跳上来。
///
/// 和安卓不同的是组件跑在另一个进程里，两边改同一份东西会互相盖掉。所以一下一个小文件：
/// 撤回 = 删掉它，算完 = 改名成 .ok，都是一步到位，谁先谁后都不会错。
enum VelvetTicks {
    /// 正常人攒不到：一周没开 App、天天勾满也就两三百下
    private static let most = 500
    /// 刚勾上就又点到「撤回」的：手快点了两下，不当真
    private static let twice: Int64 = 500

    private static func url(_ id: String, ok: Bool = false) -> URL? {
        dir?.appendingPathComponent(id + (ok ? ".ok" : ".json"))
    }

    private static var dir: URL? {
        guard let box = FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: "group.com.pgt.app") else { return nil }
        let d = box.appendingPathComponent("ticks", isDirectory: true)
        try? FileManager.default.createDirectory(at: d, withIntermediateDirectories: true)
        return d
    }

    /// 按勾的先后
    static func all() -> [VelvetTick] {
        guard let d = dir, let files = try? FileManager.default.contentsOfDirectory(at: d, includingPropertiesForKeys: nil) else { return [] }
        let ticks: [VelvetTick] = files.compactMap { f in
            guard
                let data = try? Data(contentsOf: f),
                let o = (try? JSONSerialization.jsonObject(with: data)) as? [String: Any],
                let id = o["id"] as? String, let todo = o["todo"] as? String, !todo.isEmpty
            else { return nil }
            return VelvetTick(id: id, todo: todo, day: o["day"] as? String ?? "", at: (o["at"] as? NSNumber)?.int64Value ?? 0, ok: f.pathExtension == "ok")
        }
        return ticks.sorted { ($0.at, $0.id) < ($1.at, $1.id) }
    }

    static func add(todo: String, day: String, at: Int64) {
        guard all().count < most else { return }
        let id = UUID().uuidString.lowercased(), o: [String: Any] = ["id": id, "todo": todo, "day": day, "at": at]
        guard let f = url(id), let data = try? JSONSerialization.data(withJSONObject: o) else { return }
        try? data.write(to: f, options: .atomic)
    }

    /// 撤回：还没算进 App 的才撤得掉
    static func undo(_ id: String, at now: Int64) {
        guard let t = all().first(where: { $0.id == id }), !t.ok, now < t.at || now - t.at >= twice, let f = url(id) else { return }
        try? FileManager.default.removeItem(at: f)
    }

    /// 给网页的
    static var forWeb: [[String: Any]] {
        all().filter { !$0.ok }.map { ["id": $0.id, "todo": $0.todo, "day": $0.day, "at": $0.at] }
    }

    static func settle(_ ids: [String]) {
        for t in all() where !t.ok && ids.contains(t.id) {
            if let from = url(t.id), let to = url(t.id, ok: true) { try? FileManager.default.moveItem(at: from, to: to) }
        }
    }

    /// 新快照来了：网页算过的都在里面了
    static func clear() {
        for t in all() where t.ok {
            if let f = url(t.id, ok: true) { try? FileManager.default.removeItem(at: f) }
        }
    }
}
