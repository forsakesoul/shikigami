import AppKit
import UserNotifications

func makePermits() throws -> any Permits { Permitted() }

final class Permitted: Permits {
    private static let terminals = ["com.apple.Terminal", "com.googlecode.iterm2", "com.mitchellh.ghostty"]
    /// Outside of an app bundle asking for the center ends the program.
    private var center: UNUserNotificationCenter? { Bundle.main.bundleIdentifier == nil ? nil : .current() }

    func look() async throws -> Standing {
        Standing(calendar: Store.access(.event), reminders: Store.access(.reminder), notices: await notices(), terminals: await terminals(ask: false))
    }

    func askNotices() async throws {
        // A refusal is no error here: the state says it.
        _ = try? await center?.requestAuthorization(options: [.alert, .sound, .badge])
    }

    func askTerminals() async throws { _ = await terminals(ask: true) }

    private func notices() async -> Access {
        switch await center?.notificationSettings().authorizationStatus {
        case .authorized?, .provisional?: return .granted
        case .notDetermined?: return .unasked
        default: return .denied
        }
    }

    /// The worst of those that run. Asking waits for the user, so not on a thread that others need.
    private func terminals(ask: Bool) async -> Access {
        await withCheckedContinuation { done in
            DispatchQueue.global().async {
                let all = Self.terminals.filter { !NSRunningApplication.runningApplications(withBundleIdentifier: $0).isEmpty }.map { Self.access($0, ask: ask) }
                done.resume(returning: all.isEmpty ? .idle : all.contains(.unasked) ? .unasked : all.contains(.denied) ? .denied : .granted)
            }
        }
    }

    private static func access(_ id: String, ask: Bool) -> Access {
        let target = NSAppleEventDescriptor(bundleIdentifier: id)
        switch AEDeterminePermissionToAutomateTarget(target.aeDesc, typeWildCard, typeWildCard, ask) {
        case noErr: return .granted
        case OSStatus(errAEEventNotPermitted): return .denied
        default: return .unasked
        }
    }
}
