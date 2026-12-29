import ActivityKit
import SwiftUI
import WidgetKit

@main
struct Widgets: WidgetBundle {
    var body: some Widget { WaitingActivity() }
}

private let amber = Color(red: 0.94, green: 0.66, blue: 0.24)

private struct Fox: View {
    let size: CGFloat
    var body: some View {
        if let fox = UIImage(named: "fox.png") {
            Image(uiImage: fox).resizable().interpolation(.high).scaledToFit().frame(width: size, height: size)
        }
    }
}

/// When the Mac said so, dimmed once that is long ago.
private struct Since: View {
    let context: ActivityViewContext<Waiting>
    var body: some View {
        Label { Text(context.state.at, style: .time) } icon: { Image(systemName: "clock") }
            .labelStyle(.titleAndIcon).font(.caption).monospacedDigit().lineLimit(1).fixedSize()
            .foregroundStyle(.secondary).opacity(context.isStale ? 0.6 : 1)
    }
}

struct WaitingActivity: Widget {
    var body: some WidgetConfiguration {
        ActivityConfiguration(for: Waiting.self) { context in
            // Anybody can read the lock screen: only how many.
            HStack(spacing: 12) {
                Fox(size: 36)
                Text(context.state.title).font(.headline)
                Spacer(minLength: 8)
                Since(context: context)
            }
            .padding(16)
            .foregroundStyle(.white)
            .activityBackgroundTint(.black.opacity(0.75))
            .activitySystemActionForegroundColor(.white)
        } dynamicIsland: { context in
            DynamicIsland {
                DynamicIslandExpandedRegion(.leading) { Fox(size: 34).padding(.leading, 4) }
                DynamicIslandExpandedRegion(.trailing) {
                    Since(context: context).frame(maxHeight: .infinity).padding(.trailing, 4)
                }
                DynamicIslandExpandedRegion(.bottom) {
                    VStack(alignment: .leading, spacing: 6) {
                        Text(context.state.title).font(.headline).lineLimit(1)
                        Text(context.state.names.joined(separator: " · "))
                            .font(.subheadline).foregroundStyle(.secondary).lineLimit(2)
                    }
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .padding(.horizontal, 6).padding(.top, 4)
                }
            } compactLeading: {
                Fox(size: 22)
            } compactTrailing: {
                Text("\(context.state.count)").font(.body.weight(.semibold)).monospacedDigit().foregroundStyle(amber)
            } minimal: {
                Text("\(context.state.count)").font(.body.weight(.semibold)).monospacedDigit().foregroundStyle(amber)
            }
            .keylineTint(amber)
        }
    }
}
