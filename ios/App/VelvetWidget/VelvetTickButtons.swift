import AppIntents
import SwiftUI
import WidgetKit

// 「清单」在桌面上直接勾（第 38 批 jj）。点数和记录都等打开 App 才算，这里只记下勾了哪条（见 VelvetTicks）。
// 这两个动作只给组件用、跑在组件自己的进程里，所以只进组件这个 target，也不出现在「快捷指令」里。
// 锁着屏的时候点了没反应，得先解锁：系统规定的。

struct VelvetTickIntent: AppIntent {
    static let title: LocalizedStringResource = "勾一下"
    static let isDiscoverable: Bool = false

    @Parameter(title: "任务") var todo: String

    init() {}
    init(todo: String) { self.todo = todo }

    func perform() async throws -> some IntentResult {
        let now = Date()
        // 手快点了两下、或者过了零点桌面还没翻篇：照现在的清单看这条还能不能勾，不能就只重画
        if VelvetSnapshot.read(for: now).canTick(todo) {
            VelvetTicks.add(todo: todo, day: VelvetSnapshot.localDateKey(now), at: VelvetSnapshot.ms(now))
        }
        WidgetCenter.shared.reloadAllTimelines() // 今日、征途上的数也跟着变
        return .result()
    }
}

struct VelvetUndoIntent: AppIntent {
    static let title: LocalizedStringResource = "撤回"
    static let isDiscoverable: Bool = false

    @Parameter(title: "哪一下") var tick: String

    init() {}
    init(tick: String) { self.tick = tick }

    func perform() async throws -> some IntentResult {
        VelvetTicks.undo(tick, at: VelvetSnapshot.ms(Date()))
        WidgetCenter.shared.reloadAllTimelines()
        return .result()
    }
}

/// 勾选框那一格。框已经画在底下那张画布上了，这里平时什么都不画；点下去的一瞬间系统会先换成「开着」的样子，
/// 再去跑 perform() 和重画——所以「开着」就是立刻把框填上，不用干等那一下。
private struct TickStyle: ToggleStyle {
    /// 这一帧本来就是勾上的
    let was: Bool
    let paint: (inout GraphicsContext, CGSize) -> Void

    func makeBody(configuration: Configuration) -> some View {
        ZStack {
            Rectangle().fill(Color.white.opacity(0.001))
            if configuration.isOn, !was { Canvas { ctx, size in paint(&ctx, size) } }
        }
        .contentShape(Rectangle())
    }
}

/// 清单上铺的点击区：左边一列是勾选框，右边一列是刚勾过那几行的「撤回」。
/// 每行摆在哪和画的时候用同一份 AgendaRows，永远对得上；点别处照旧打开 App。BIG DEAL 按步骤走，不在这里勾。
struct VelvetTickButtons: View {
    let snap: VelvetSnapshot
    let square: Bool

    var body: some View {
        GeometryReader { geo in
            let k = Face.unit(geo.size.width, geo.size.height, square: square)
            let g = AgendaRows(snap, geo.size.width / k, geo.size.height / k, unit: k, square: square)
            ForEach(0..<g.shown, id: \.self) { i in
                if !snap.agendaItems[i].id.isEmpty {
                    box(snap.agendaItems[i], i, g, k)
                        .frame(width: (g.x0 + AgendaRows.tickW) * k, height: g.pitch * k)
                        .position(x: (g.x0 + AgendaRows.tickW) * k / 2, y: g.mid(i) * k)
                }
                if snap.agendaItems[i].fresh, let tick = snap.agendaItems[i].tick {
                    Button(intent: VelvetUndoIntent(tick: tick)) {
                        Rectangle().fill(Color.white.opacity(0.001)).contentShape(Rectangle())
                    }
                    .buttonStyle(.plain)
                    .frame(width: geo.size.width - (g.x1 - AgendaRows.undoW) * k, height: g.pitch * k)
                    .position(x: (geo.size.width + (g.x1 - AgendaRows.undoW) * k) / 2, y: g.mid(i) * k)
                    .accessibilityLabel("撤回：" + snap.agendaItems[i].title)
                }
            }
        }
    }

    @ViewBuilder
    private func box(_ it: VelvetAgendaItem, _ i: Int, _ g: AgendaRows, _ k: CGFloat) -> some View {
        if it.ticked, let tick = it.tick {
            // 勾完了还停在原地的：再点一下框，和点「撤回」一样
            Toggle(isOn: true, intent: VelvetUndoIntent(tick: tick)) { EmptyView() }
                .toggleStyle(TickStyle(was: true) { _, _ in })
                .accessibilityLabel(it.title)
        } else {
            Toggle(isOn: false, intent: VelvetTickIntent(todo: it.id)) { EmptyView() }
                .toggleStyle(TickStyle(was: false) { ctx, size in
                    let p = Pen(ctx, Skin.of(snap), unit: k, size.width, size.height, bare: true)
                    Face.listTick(p, g.x0 + 7, g.pitch / 2, 6, done: it.count + 1 >= it.target, count: it.target > 1,
                                  CGFloat(it.count + 1) / CGFloat(max(1, it.target)), Face.tone(p.s, lit: i == g.next))
                })
                .accessibilityLabel(it.target > 1 ? "加一次：\(it.title)，\(it.count)/\(it.target)" : it.title)
        }
    }
}
