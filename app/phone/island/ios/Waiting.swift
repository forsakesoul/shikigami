import ActivityKit
import Foundation

/// What the Dynamic Island and the lock screen are told. The app and the widget
/// are both built with this file: the system matches the two by it.
struct Waiting: ActivityAttributes {
    struct ContentState: Codable, Hashable {
        /// The number in words, in the app's language.
        var title: String
        var count: Int
        /// The sessions that wait, for the island only: the lock screen is for anybody to read.
        var names: [String]
        /// When the Mac said so.
        var at: Date
    }
}
