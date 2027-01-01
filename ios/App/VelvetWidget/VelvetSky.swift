import Foundation

/// 小组件自己取天气（第 48 批 b），对位安卓的 VelvetSky.java：设置 → 桌面小组件里开了「每小时取一次天气」才有。
///
/// 去哪取、代码认成什么图标，都由 App 写成一张单子放进 App Group（utils/weather.ts 的 widgetSkyPlan）。
/// 这里只照单子发一次请求、认三种返回（和风新接口、和风 v7、Open-Meteo），不另抄一份表。
/// 系统重排「此刻」「日期牌」的时间线时顺手取（VelvetMomentProvider、VelvetDateProvider），一小时最多一次。
/// 单子里有用户自己的 KEY 和城市的经纬度，只存在本机；关掉开关就删。App 和组件两边都编进这个文件。
///
/// 【出错就停手】配置类的错（4xx，限流除外）记下来，直到 App 送来一张新单子都不再发；限流和服务端的错越等越久，最长一天。
enum VelvetSky {
    private static let planKey = "velvet_sky_plan", ownKey = "velvet_sky_own", failKey = "velvet_sky_fail"
    private static let hour: TimeInterval = 3600
    private static var store: UserDefaults? { UserDefaults(suiteName: "group.com.pgt.app") }

    private static func load(_ key: String) -> [String: Any]? {
        guard let t = store?.string(forKey: key), let d = t.data(using: .utf8) else { return nil }
        return (try? JSONSerialization.jsonObject(with: d)) as? [String: Any]
    }
    private static func save(_ key: String, _ v: [String: Any]) {
        guard let d = try? JSONSerialization.data(withJSONObject: v), let t = String(data: d, encoding: .utf8) else { return }
        store?.set(t, forKey: key)
    }

    static var on: Bool { store?.string(forKey: planKey) != nil }
    /// 自己取到的那一份：icon、text、temp、at（毫秒）
    static var own: [String: Any]? { on ? load(ownKey) : nil }
    static var fail: [String: Any]? { load(failKey) }

    /// App 送来单子；nil = 不取了。和手上这张一样就什么都不动，again = 「再试一次」才把以前的错勾销。返回换没换
    @discardableResult
    static func setPlan(_ json: String?, again: Bool) -> Bool {
        if let json = json {
            if !again, store?.string(forKey: planKey) == json { return false }
            store?.set(json, forKey: planKey)
        } else {
            guard on else { return false }
            store?.removeObject(forKey: planKey)
            store?.removeObject(forKey: ownKey)
        }
        store?.removeObject(forKey: failKey)
        return true
    }

    /// 该取就取一次再回话；没开、刚取过、被错误叫停的，马上回话。last = 手上那份天气是什么时候的
    static func refresh(since last: Date?, _ done: @escaping () -> Void) {
        let now = Date(), f = fail
        guard let plan = load(planKey), let urls = plan["urls"] as? [String], !urls.isEmpty,
              now.timeIntervalSince(last ?? .distantPast) > 45 * 60,
              !((f?["stop"] as? Bool) ?? false), now.timeIntervalSince1970 * 1000 >= ((f?["next"] as? NSNumber)?.doubleValue ?? 0)
        else { done(); return }
        ask(urls, 0) { status, body in
            var code = status, title = "", type = ""
            if let e = body["error"] as? [String: Any] { title = e["title"] as? String ?? ""; type = e["type"] as? String ?? "" }
            // v7 把错误码写在 200 的返回里
            if code == 200, let c = body["code"] as? String, c != "200" { code = Int(c) ?? 500 }
            if code == 200 {
                if let v = parse(plan, body, now) {
                    if on { save(ownKey, v); store?.removeObject(forKey: failKey) }
                    done()
                    return
                }
                code = body.isEmpty ? 0 : 500
            }
            let n = min(5, ((f?["n"] as? NSNumber)?.intValue ?? 0) + 1), stop = code >= 400 && code < 500 && code != 429 && code != 408
            // 断网的下次照常再试；限流、服务端出错的越等越久
            let wait = code == 0 ? 0 : min(24 * hour, hour * pow(2, Double(n - 1))) - 300, at = now.timeIntervalSince1970
            save(failKey, ["at": (at * 1000).rounded(), "status": code, "title": title, "type": type, "n": n, "stop": stop, "next": ((at + wait) * 1000).rounded()])
            done()
        }
    }

    /// 一个个地址问下去：404（新接口在这台 Host 上不在）才退到后面那个。连不上 = 0
    private static func ask(_ urls: [String], _ i: Int, _ done: @escaping (Int, [String: Any]) -> Void) {
        guard let u = URL(string: urls[i]) else { done(0, [:]); return }
        var r = URLRequest(url: u, cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: 12)
        r.setValue("application/json", forHTTPHeaderField: "Accept")
        URLSession.shared.dataTask(with: r) { data, resp, _ in
            let status = (resp as? HTTPURLResponse)?.statusCode ?? 0
            if status == 404, i + 1 < urls.count { ask(urls, i + 1, done); return }
            let body = data.flatMap { (try? JSONSerialization.jsonObject(with: $0)) as? [String: Any] } ?? [:]
            done(status, body)
        }.resume()
    }

    /// 三种返回都认；认不出返回 nil
    static func parse(_ plan: [String: Any], _ o: [String: Any], _ now: Date) -> [String: Any]? {
        func num(_ v: Any?) -> Double? { (v as? NSNumber)?.doubleValue ?? (v as? String).flatMap(Double.init) }
        var code = "", text = "", temp: Double?
        let h = Calendar.current.component(.hour, from: now)
        var night = h < 6 || h >= 18
        if let c = o["condition"] as? [String: Any] {
            code = c["code"] as? String ?? ""
            text = c["text"] as? String ?? ""
            temp = num((o["temperature"] as? [String: Any])?["value"])
        } else if let v = o["now"] as? [String: Any] {
            code = v["icon"] as? String ?? ""
            text = v["text"] as? String ?? ""
            temp = num(v["temp"])
        } else if let v = o["current"] as? [String: Any] {
            code = String(Int(num(v["weather_code"]) ?? -1))
            temp = num(v["temperature_2m"])
            night = num(v["is_day"]) == 0
            text = (plan["words"] as? [String: String])?[code] ?? ""
        }
        guard let t = temp else { return nil }
        // 「白天的|夜里的」，只写一个的就是不分
        let icon = ((plan["icons"] as? [String: String])?[code] ?? "unknown").components(separatedBy: "|")
        return ["icon": night && icon.count > 1 ? icon[1] : icon[0], "text": text, "temp": Int(t.rounded()), "at": (now.timeIntervalSince1970 * 1000).rounded()]
    }
}
