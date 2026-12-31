import EventKit
import Foundation

func makeDiary() throws -> any Diary { Reader() }

final class Reader: Diary {
    private let store = Store()
    func access() throws -> Access { Store.access(.event) }
    func ask() async throws -> Access { await store.askEvents() }
    func read(from: Date, to: Date) async throws -> [Event] { try await store.read(from, to) }
}

extension Store {
    func askEvents() async -> Access {
        await ask([.event])
        return Store.access(.event)
    }

    func read(_ from: Date, _ to: Date) throws -> [Event] {
        guard Store.access(.event) == .granted else { throw PlannerError.denied }
        store.refreshSourcesIfNecessary()
        // What Planner wrote is on the page as what it was found from.
        let theirs = store.calendars(for: .event).filter { $0.type != .birthday && !Store.isOwn($0) }
        // None given would mean all of them.
        if theirs.isEmpty { return [] }
        return store.events(matching: store.predicateForEvents(withStart: from, end: to, calendars: theirs)).filter { e in
            e.status != .canceled && !(e.attendees ?? []).contains { $0.isCurrentUser && $0.participantStatus == .declined }
        }.map { e in
            let start: Date = e.startDate, end = max(e.endDate ?? start, start)
            // The last second still belongs to the last day.
            let last = max(end.addingTimeInterval(-1), start)
            let by = e.organizer.flatMap { $0.isCurrentUser ? nil : $0.name } ?? ""
            return Event(title: e.title ?? "", `where`: e.location ?? "", by: by, from: start, to: end,
                         day: e.isAllDay ? Store.day(start) : "", last: e.isAllDay ? Store.day(last) : "")
        }
    }

    private static func day(_ at: Date) -> String {
        var c = Calendar(identifier: .gregorian)
        c.timeZone = .current
        let p = c.dateComponents([.year, .month, .day], from: at)
        return String(format: "%04d-%02d-%02d", p.year ?? 0, p.month ?? 0, p.day ?? 0)
    }
}
