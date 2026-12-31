import AVFoundation
import Speech

/// Turns sound into text, turn by turn, and keeps none of it. It is fed from one thread.
protocol Listener: AnyObject {
    func feed(_ sound: AVAudioPCMBuffer)
    /// What was heard so far does not count any more.
    func fresh(_ turn: Int)
    func end()
}

/// How a language can be understood here. phone: without a network. fetch: that too, once Apple's model of it is
/// loaded. apple: only with the sound sent to Apple. none: not at all.
enum How: String { case phone, fetch, apple, none }

enum Ears {
    static let usual = ["zh-Hans": "zh-CN", "en": "en-US", "ja": "ja-JP", "es": "es-ES"]

    /// The app's language as the user speaks it: en-GB for somebody whose phone says so.
    static func locale(_ lang: String) -> Locale {
        let base = Locale.Language(identifier: lang)
        if base.languageCode != .chinese {
            let known = SFSpeechRecognizer.supportedLocales()
            for id in Locale.preferredLanguages {
                let mine = Locale(identifier: id)
                if mine.language.languageCode == base.languageCode,
                   let same = known.first(where: { $0.identifier(.bcp47) == mine.identifier(.bcp47) }) { return same }
            }
        }
        return Locale(identifier: usual[lang] ?? lang)
    }

    static func how(_ lang: String) async -> How {
        let locale = locale(lang)
        if #available(iOS 26, macOS 26, *), let model = await Model(locale) {
            switch await AssetInventory.status(forModules: [model.module]) {
            case .installed: return .phone
            case .supported, .downloading: return .fetch
            default: break
            }
        }
        guard let old = SFSpeechRecognizer(locale: locale) else { return .none }
        return old.supportsOnDeviceRecognition ? .phone : .apple
    }

    static func fetch(_ lang: String) async throws {
        guard #available(iOS 26, macOS 26, *), let model = await Model(locale(lang)) else { return }
        try await AssetInventory.assetInstallationRequest(supporting: [model.module])?.downloadAndInstall()
    }

    /// Whether it takes the older way, for which the system asks the user a question of its own.
    static func isOld(_ lang: String) async -> Bool {
        if #available(iOS 26, macOS 26, *), let model = await Model(locale(lang)) {
            return await AssetInventory.status(forModules: [model.module]) != .installed
        }
        return true
    }

    /// names are those that the user is likely to say. They stay on the phone. failed gets net or ears.
    static func open(_ lang: String, apple: Bool, names: [String], heard: @escaping (Int, String) -> Void,
                     failed: @escaping (String) -> Void) async -> Listener? {
        let locale = locale(lang), known = Names(lang, names), heard = { heard($0, known.right($1)) }
        if #available(iOS 26, macOS 26, *), let model = await Model(locale),
           await AssetInventory.status(forModules: [model.module]) == .installed {
            return await NewEar(model, names, heard, failed)
        }
        guard let old = SFSpeechRecognizer(locale: locale), old.supportsOnDeviceRecognition || apple else { return nil }
        return OldEar(old, names, heard, failed)
    }
}

/// Chinese names are mostly heard as other characters that sound the same. Apple's model for conversations does not
/// take the names it is given, so they are put right here.
struct Names {
    private var by: [[String]: String] = [:]

    init(_ lang: String, _ names: [String]) {
        guard lang.hasPrefix("zh") else { return }
        for name in names where (2...6).contains(name.count) && name.allSatisfy(Self.han) {
            let key = Self.key(Array(name))
            // Two that sound the same are nobody's.
            by[key] = by[key] == nil || by[key] == name ? name : ""
        }
    }

    private static func han(_ c: Character) -> Bool { c.unicodeScalars.allSatisfy { (0x4E00...0x9FFF).contains($0.value) } }

    /// With only two characters the tones have to be the same too.
    private static func key(_ chars: [Character]) -> [String] {
        chars.map {
            let x = NSMutableString(string: String($0))
            CFStringTransform(x, nil, kCFStringTransformMandarinLatin, false)
            if chars.count > 2 { CFStringTransform(x, nil, kCFStringTransformStripDiacritics, false) }
            return x as String
        }
    }

    func right(_ text: String) -> String {
        if by.isEmpty { return text }
        let chars = Array(text), names = Set(by.values)
        var out = "", i = 0
        next: while i < chars.count {
            for n in stride(from: min(6, chars.count - i), through: 2, by: -1) {
                let part = Array(chars[i..<i + n])
                guard part.allSatisfy(Self.han) else { continue }
                if let name = names.contains(String(part)) ? String(part) : by[Self.key(part)], name != "" {
                    out += name
                    i += n
                    continue next
                }
            }
            out.append(chars[i])
            i += 1
        }
        return out
    }
}

/// Sound in another format, of the first channel only: with echo cancellation the others are not for listening.
final class Converter {
    private let to: AVAudioFormat
    private var from: AVAudioFormat?
    private var converter: AVAudioConverter?

    init(_ to: AVAudioFormat) { self.to = to }

    func convert(_ sound: AVAudioPCMBuffer) -> AVAudioPCMBuffer? {
        if from != sound.format {
            from = sound.format
            converter = AVAudioConverter(from: sound.format, to: to)
            if sound.format.channelCount > 1 { converter?.channelMap = [0] }
        }
        let room = AVAudioFrameCount(Double(sound.frameLength) * to.sampleRate / sound.format.sampleRate) + 64
        guard let converter, let out = AVAudioPCMBuffer(pcmFormat: to, frameCapacity: room) else { return nil }
        var given = false
        let got = converter.convert(to: out, error: nil) { _, status in
            status.pointee = given ? .noDataNow : .haveData
            defer { given = true }
            return given ? nil : sound
        }
        return got == .error || out.frameLength == 0 ? nil : out
    }
}

/// Apple's model for conversations, or the one for dictation on phones that cannot run that.
@available(iOS 26, macOS 26, *)
enum Model {
    case talk(SpeechTranscriber)
    case dictation(DictationTranscriber)

    init?(_ locale: Locale) async {
        if SpeechTranscriber.isAvailable, let l = await SpeechTranscriber.supportedLocale(equivalentTo: locale) {
            self = .talk(SpeechTranscriber(locale: l, transcriptionOptions: [], reportingOptions: [.volatileResults, .fastResults], attributeOptions: []))
        } else if let l = await DictationTranscriber.supportedLocale(equivalentTo: locale) {
            self = .dictation(DictationTranscriber(locale: l, preset: .progressiveLongDictation))
        } else {
            return nil
        }
    }

    var module: any SpeechModule {
        switch self {
        case .talk(let m): return m
        case .dictation(let m): return m
        }
    }

    func read(_ each: (CMTimeRange, String, Bool) -> Void) async throws {
        switch self {
        case .talk(let m): for try await r in m.results { each(r.range, String(r.text.characters), r.isFinal) }
        case .dictation(let m): for try await r in m.results { each(r.range, String(r.text.characters), r.isFinal) }
        }
    }
}

/// From iOS 26 on. It never sends sound anywhere.
@available(iOS 26, macOS 26, *)
final class NewEar: Listener {
    private let analyzer: SpeechAnalyzer
    private let input: AsyncStream<AnalyzerInput>.Continuation
    private let converter: Converter
    private let rate: Double
    private let heard: (Int, String) -> Void
    private let lock = NSLock()
    private var frames: Int64 = 0
    /// Until when it was all of an earlier turn.
    private var mark = CMTime.zero
    private var turn = 0
    private var sure = ""
    private var ended = false

    init?(_ model: Model, _ names: [String], _ heard: @escaping (Int, String) -> Void, _ failed: @escaping (String) -> Void) async {
        guard let format = await SpeechAnalyzer.bestAvailableAudioFormat(compatibleWith: [model.module]) else { return nil }
        let (sounds, input) = AsyncStream.makeStream(of: AnalyzerInput.self)
        analyzer = SpeechAnalyzer(modules: [model.module])
        self.input = input
        converter = Converter(format)
        rate = format.sampleRate
        self.heard = heard
        let context = AnalysisContext()
        context.contextualStrings = [.general: names]
        try? await analyzer.setContext(context)
        do { try await analyzer.start(inputSequence: sounds) } catch { return nil }
        Task { [weak self] in
            do {
                try await model.read { self?.take($0, $1, $2) }
            } catch {
                if let self, !self.lock.withLock({ self.ended }) { failed("ears") }
            }
        }
    }

    private func take(_ range: CMTimeRange, _ text: String, _ final: Bool) {
        lock.lock()
        // What is final reaches a moment past the mark.
        guard !ended, range.end.seconds > mark.seconds + 0.15 else { return lock.unlock() }
        let all = sure + text, turn = turn
        if final { sure = all }
        lock.unlock()
        heard(turn, all)
    }

    func feed(_ sound: AVAudioPCMBuffer) {
        guard let x = converter.convert(sound) else { return }
        lock.withLock { frames += Int64(x.frameLength) }
        input.yield(AnalyzerInput(buffer: x))
    }

    func fresh(_ turn: Int) {
        let until = lock.withLock {
            self.turn = turn
            sure = ""
            mark = CMTime(value: frames, timescale: CMTimeScale(rate))
            return mark
        }
        // Else the next words may come together with these.
        if until > .zero { Task { try? await analyzer.finalize(through: until) } }
    }

    func end() {
        lock.withLock { ended = true }
        input.finish()
        Task { await analyzer.cancelAndFinishNow() }
    }
}

/// Before iOS 26, and for languages that only Apple's servers understand.
final class OldEar: Listener {
    private let recognizer: SFSpeechRecognizer
    private let names: [String]
    private let heard: (Int, String) -> Void
    private let failed: (String) -> Void
    private let lock = NSRecursiveLock()
    private var request: SFSpeechAudioBufferRecognitionRequest?
    private var task: SFSpeechRecognitionTask?
    private var converter: Converter?
    private var turn = 0
    private var sure = ""
    private var last = ""
    private var round = 0
    private var began = Date()
    private var failures = 0

    init(_ recognizer: SFSpeechRecognizer, _ names: [String], _ heard: @escaping (Int, String) -> Void, _ failed: @escaping (String) -> Void) {
        self.recognizer = recognizer
        self.names = names
        self.heard = heard
        self.failed = failed
        lock.withLock { begin() }
    }

    private func begin() {
        round += 1
        task?.cancel()
        request?.endAudio()
        let mine = round, r = SFSpeechAudioBufferRecognitionRequest(), alone = recognizer.supportsOnDeviceRecognition
        r.shouldReportPartialResults = true
        r.requiresOnDeviceRecognition = alone
        r.addsPunctuation = true
        if alone { r.contextualStrings = names }
        (request, last, began) = (r, "", Date())
        converter = Converter(r.nativeAudioFormat)
        task = recognizer.recognitionTask(with: r) { [weak self] result, error in self?.take(mine, result, error) }
    }

    private func take(_ of: Int, _ result: SFSpeechRecognitionResult?, _ error: Error?) {
        lock.lock()
        defer { lock.unlock() }
        guard of == round else { return }
        if let result {
            failures = 0
            last = result.bestTranscription.formattedString
            heard(turn, sure + last)
        }
        guard error != nil || result?.isFinal == true else { return }
        // It ends by itself after a silence, or after a minute. What was heard stays.
        if error != nil, last.isEmpty {
            failures += 1
            if !recognizer.supportsOnDeviceRecognition, !recognizer.isAvailable || (error as NSError?)?.domain == NSURLErrorDomain {
                round += 1
                return failed("net")
            }
            // A second without a word is an error too, but five at once are not that.
            if failures >= 5, Date().timeIntervalSince(began) < 1 {
                round += 1
                return failed(recognizer.supportsOnDeviceRecognition ? "ears" : "net")
            }
        }
        if !last.isEmpty { sure += last + (last.last?.isASCII == true ? " " : "") }
        begin()
    }

    func feed(_ sound: AVAudioPCMBuffer) {
        lock.lock()
        defer { lock.unlock() }
        // Apple stops at a minute, perhaps in the middle of the next sentence.
        if last.isEmpty, Date().timeIntervalSince(began) > 45 { begin() }
        if let x = converter?.convert(sound) { request?.append(x) }
    }

    func fresh(_ turn: Int) {
        lock.lock()
        defer { lock.unlock() }
        self.turn = turn
        sure = ""
        failures = 0
        begin()
    }

    func end() {
        lock.lock()
        defer { lock.unlock() }
        round += 1
        task?.cancel()
        request?.endAudio()
        (task, request) = (nil, nil)
    }
}
