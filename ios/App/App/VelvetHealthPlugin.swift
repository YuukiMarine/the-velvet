import Foundation
import Capacitor
import HealthKit

/// 步数和运动的 iOS 侧（第 38 批 kk，对位安卓的 VelvetHealthPlugin.java）：从系统的「健康」里读，**只读，不写**。
///
/// 读什么：每天的步数，近几天的体能训练，以及训练走了多远（步行跑步 / 骑车 / 游泳三种距离）。
/// 什么时候读：设置里打开开关之后，每次打开 App。读到的直接交给网页，这边不存。
/// 系统不告诉 App 用户给没给权限（没给的话读出来就是空的），所以 denied 恒为 false，读不到时由设置页上说去哪儿开。
///
/// 苹果的规矩：从「健康」里知道的事不能给第三方，用户同意也不行，除非对方也是做健康的。网页那一侧照着做，
/// 见 src/utils/healthBorn.ts：由它们记下的记录不给 AI、不发到据点。
/// 网页侧入口：registerPlugin('VelvetHealth')（方法表见 VelvetHealthPlugin.m）。
/// 要用得上：App.entitlements 里的 HealthKit、Info.plist 里的 NSHealthShareUsageDescription（少了会闪退）、开发者后台的能力三处都要有。
@objc(VelvetHealthPlugin)
public class VelvetHealthPlugin: CAPPlugin {
    private let store = HKHealthStore()
    private let steps = HKQuantityType(.stepCount)
    private var reads: Set<HKObjectType> {
        [steps, HKObjectType.workoutType(), HKQuantityType(.distanceWalkingRunning), HKQuantityType(.distanceCycling), HKQuantityType(.distanceSwimming)]
    }

    private var look: [String: Any] { ["source": "health", "able": HKHealthStore.isHealthDataAvailable(), "denied": false] }

    @objc func state(_ call: CAPPluginCall) {
        call.resolve(look)
    }

    /// 开：弹一次系统的授权页（问过就不再弹）。关：这边没有要停的，不再来读就是
    @objc func turn(_ call: CAPPluginCall) {
        guard call.getBool("on") ?? false, HKHealthStore.isHealthDataAvailable() else {
            call.resolve(look)
            return
        }
        store.requestAuthorization(toShare: nil, read: reads) { _, _ in call.resolve(self.look) }
    }

    /// 系统没有直达那一页的公开入口，不拿私有的网址去碰
    @objc func openSettings(_ call: CAPPluginCall) {
        call.resolve()
    }

    /// 两样各查各的，都回来了一起交
    private final class Found {
        var steps: [[String: Any]] = []
        var workouts: [[String: Any]] = []
    }

    @objc func read(_ call: CAPPluginCall) {
        guard HKHealthStore.isHealthDataAvailable() else {
            call.resolve(["steps": [], "workouts": []])
            return
        }
        let days = max(1, min(10, call.getInt("days") ?? 4))
        // 换了手机、网页那边还记着「开着」：这里会补问一次；问过的不会再弹
        store.requestAuthorization(toShare: nil, read: reads) { _, _ in
            let now = Date(), cal = Calendar(identifier: .gregorian)
            let from = cal.date(byAdding: .day, value: 1 - days, to: cal.startOfDay(for: now)) ?? now
            let found = Found(), group = DispatchGroup()

            group.enter()
            let count = HKStatisticsCollectionQuery(quantityType: self.steps, quantitySamplePredicate: HKQuery.predicateForSamples(withStart: from, end: now), options: .cumulativeSum,
                                                    anchorDate: from, intervalComponents: DateComponents(day: 1))
            count.initialResultsHandler = { _, all, _ in
                all?.enumerateStatistics(from: from, to: now) { one, _ in
                    guard let n = one.sumQuantity()?.doubleValue(for: .count()) else { return }
                    let d = cal.dateComponents([.year, .month, .day], from: one.startDate)
                    found.steps.append(["day": String(format: "%04d-%02d-%02d", d.year ?? 0, d.month ?? 0, d.day ?? 0), "n": Int(n.rounded())])
                }
                group.leave()
            }
            self.store.execute(count)

            group.enter()
            self.store.execute(HKSampleQuery(sampleType: HKObjectType.workoutType(), predicate: HKQuery.predicateForSamples(withStart: from, end: now), limit: HKObjectQueryNoLimit, sortDescriptors: nil) { _, all, _ in
                found.workouts = (all ?? []).compactMap { ($0 as? HKWorkout).flatMap(Self.tell) }
                group.leave()
            })

            group.notify(queue: .main) { call.resolve(["steps": found.steps, "workouts": found.workouts]) }
        }
    }

    /// 一次训练交给网页的样子。步行不报：和步数是一回事
    private static func tell(_ w: HKWorkout) -> [String: Any]? {
        guard w.workoutActivityType != .walking else { return nil }
        var o: [String: Any] = [
            "id": w.uuid.uuidString, "kind": kind(w.workoutActivityType),
            "from": w.startDate.timeIntervalSince1970 * 1000, "to": w.endDate.timeIntervalSince1970 * 1000,
            "minutes": Int((w.duration / 60).rounded()), // 扣掉暂停的那一段
        ]
        if let m = meters(w), m > 0 { o["meters"] = Int(m.rounded()) }
        return o
    }

    private static func meters(_ w: HKWorkout) -> Double? {
        if #available(iOS 16.0, *) {
            let by: HKQuantityTypeIdentifier
            switch w.workoutActivityType {
            case .cycling, .handCycling: by = .distanceCycling
            case .swimming: by = .distanceSwimming
            default: by = .distanceWalkingRunning
            }
            if let sum = w.statistics(for: HKQuantityType(by))?.sumQuantity() { return sum.doubleValue(for: .meter()) }
        }
        return w.totalDistance?.doubleValue(for: .meter())
    }

    /// 名字对应 src/utils/health.ts 的 KINDS
    private static func kind(_ t: HKWorkoutActivityType) -> String {
        switch t {
        case .running: return "run"
        case .cycling, .handCycling: return "ride"
        case .swimming: return "swim"
        case .yoga: return "yoga"
        case .functionalStrengthTraining, .traditionalStrengthTraining, .coreTraining: return "strength"
        case .highIntensityIntervalTraining: return "hiit"
        case .rowing: return "row"
        case .elliptical: return "elliptical"
        case .stairClimbing, .stairs, .stepTraining: return "stairs"
        case .jumpRope: return "rope"
        case .cardioDance, .socialDance, .barre: return "dance"
        case .pilates: return "pilates"
        case .flexibility, .preparationAndRecovery, .cooldown: return "stretch"
        case .hiking: return "hike"
        case .climbing: return "climb"
        case .basketball: return "basketball"
        case .soccer: return "football"
        case .badminton: return "badminton"
        case .tableTennis: return "pingpong"
        case .tennis: return "tennis"
        case .volleyball: return "volleyball"
        case .crossCountrySkiing, .downhillSkiing, .snowboarding, .snowSports: return "ski"
        case .skatingSports: return "skate"
        case .boxing, .kickboxing, .martialArts, .wrestling: return "martial"
        case .taiChi: return "taichi"
        case .golf: return "golf"
        case .wheelchairWalkPace, .wheelchairRunPace: return "wheelchair"
        default: return "other"
        }
    }
}
