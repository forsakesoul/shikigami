import ActivityKit
import UIKit

/// Keeps one Live Activity as long as something waits.
final class IslandPlugin: MyGoPlugin {
    /// What the user swiped away: the same does not come up again. That it is gone
    /// is not enough to tell: iOS takes it down after eight hours, an update of the
    /// app does too.
    private let swipedKey = "island.swiped"
    private var last: Task<Void, Never>?
    private var key = ""
    /// The one that is listened to, until this app ends it.
    private var watched: String?
    private var now: (state: Waiting.ContentState, key: String)?

    init() {
        // It can come up only while the app is in front, which it is not yet when
        // it hears from the Mac right after its start.
        NotificationCenter.default.addObserver(
            forName: UIApplication.didBecomeActiveNotification, object: nil, queue: .main
        ) { [weak self] _ in
            guard let self, let now = self.now else { return }
            self.put(now.state, now.key) { _ in }
        }
    }

    func call(_ method: String, _ args: [String: Any], _ reply: @escaping PluginReply) {
        guard method == "show" else { return reply(.failure(PluginFailure("UnknownMethod", method))) }
        let state = Waiting.ContentState(
            title: args["title"] as? String ?? "", count: args["count"] as? Int ?? 0,
            names: args["names"] as? [String] ?? [], at: Date(timeIntervalSince1970: args["at"] as? Double ?? 0))
        let key = args["key"] as? String ?? ""
        now = (state, key)
        put(state, key, reply)
    }

    private func put(_ state: Waiting.ContentState, _ key: String, _ reply: @escaping PluginReply) {
        let before = last
        // One after the other, or two of them could each start one.
        last = Task { @MainActor in
            await before?.value
            do {
                try await self.show(state, key)
                reply(.success(nil))
            } catch {
                reply(.failure(PluginFailure("Unavailable", "\(error)")))
            }
        }
    }

    @MainActor private func show(_ state: Waiting.ContentState, _ key: String) async throws {
        let store = UserDefaults.standard
        let up = Activity<Waiting>.activities.filter { $0.activityState == .active || $0.activityState == .stale }
        guard state.count > 0 else {
            watched = nil
            for a in up { await a.end(nil, dismissalPolicy: .immediate) }
            store.removeObject(forKey: swipedKey)
            return
        }
        // Until the Mac says more, the number is only what it was.
        let content = ActivityContent(state: state, staleDate: state.at.addingTimeInterval(30 * 60))
        if let a = up.first {
            for more in up.dropFirst() { await more.end(nil, dismissalPolicy: .immediate) }
            self.key = key
            watch(a)
            await a.update(content)
            return
        }
        guard ActivityAuthorizationInfo().areActivitiesEnabled, store.string(forKey: swipedKey) != key,
              UIApplication.shared.applicationState != .background else { return }
        self.key = key
        watch(try Activity.request(attributes: Waiting(), content: content))
    }

    @MainActor private func watch(_ a: Activity<Waiting>) {
        guard watched != a.id else { return }
        watched = a.id
        Task { @MainActor in
            for await s in a.activityStateUpdates {
                guard self.watched == a.id, s != .ended else { break }
                if s == .dismissed {
                    UserDefaults.standard.set(self.key, forKey: self.swipedKey)
                    break
                }
            }
            if self.watched == a.id { self.watched = nil }
        }
    }
}
