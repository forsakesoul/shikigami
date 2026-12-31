import AVFoundation
import Speech
import UIKit

/// The microphone and the voice of the phone, while the app is open. Sound is neither kept nor given to Go: only text is.
final class VoicePlugin: NSObject, MyGoPlugin, AVSpeechSynthesizerDelegate {
    private let queue = DispatchQueue(label: "shikigami.voice")
    private let mouth = AVSpeechSynthesizer()
    // All below on queue.
    private var engine: AVAudioEngine?
    private var player = AVAudioPlayerNode()
    private var ear: Listener?
    private var turn = 0
    /// Counts what is asked for, so that what comes late is left out.
    private var run = 0
    private var saying = Saying()

    private struct Saying {
        var n = 0 // of view.Speech, 0 for nothing
        var words: AVSpeechUtterance?
        var open = 0 // buffers that are still to be heard
        var some = false, made = false // some sound came, and all of it did
        var plain = false // the system plays it, not the engine
    }

    /// What the voice is played in. Going through the engine, the echo cancellation knows it.
    private let sound = AVAudioFormat(commonFormat: .pcmFormatFloat32, sampleRate: 24_000, channels: 1, interleaved: false)!

    override init() {
        super.init()
        mouth.delegate = self
        let on = NotificationCenter.default, session = AVAudioSession.sharedInstance()
        on.addObserver(forName: UIApplication.didEnterBackgroundNotification, object: nil, queue: nil) { [weak self] _ in self?.over("away") }
        on.addObserver(forName: AVAudioSession.interruptionNotification, object: session, queue: nil) { [weak self] note in
            if note.userInfo?[AVAudioSessionInterruptionTypeKey] as? UInt == AVAudioSession.InterruptionType.began.rawValue { self?.over("call") }
        }
        on.addObserver(forName: AVAudioSession.mediaServicesWereResetNotification, object: session, queue: nil) { [weak self] _ in self?.over("failed") }
        on.addObserver(forName: AVAudioSession.routeChangeNotification, object: session, queue: nil) { [weak self] note in
            guard note.userInfo?[AVAudioSessionRouteChangeReasonKey] as? UInt == AVAudioSession.RouteChangeReason.oldDeviceUnavailable.rawValue,
                  let was = note.userInfo?[AVAudioSessionRouteChangePreviousRouteKey] as? AVAudioSessionRouteDescription,
                  was.outputs.contains(where: { $0.portType != .builtInSpeaker && $0.portType != .builtInReceiver }) else { return }
            self?.over("headset")
        }
        on.addObserver(forName: .AVAudioEngineConfigurationChange, object: nil, queue: nil) { [weak self] note in
            let of = note.object as? AVAudioEngine
            self?.queue.async { self?.moved(of) }
        }
    }

    func call(_ method: String, _ args: [String: Any], _ reply: @escaping PluginReply) {
        let lang = args["lang"] as? String ?? "en"
        switch method {
        case "look":
            Task {
                let how = await Ears.how(lang)
                reply(.success(["how": how.rawValue, "voices": Self.voices(lang).map { ["id": $0.identifier, "name": $0.name, "quality": Self.quality($0)] }]))
            }
        case "fetch":
            Task {
                do {
                    try await Ears.fetch(lang)
                    reply(.success(nil))
                } catch {
                    reply(.failure(PluginFailure("Unavailable", error.localizedDescription)))
                }
            }
        case "settings":
            if let url = URL(string: UIApplication.openSettingsURLString) { UIApplication.shared.open(url) }
            reply(.success(nil))
        default:
            queue.async {
                switch method {
                case "listen": self.listen(args["run"] as? Int ?? 0, lang, args["apple"] as? Bool ?? false, args["names"] as? [String] ?? [])
                case "fresh":
                    self.turn = args["turn"] as? Int ?? 0
                    self.ear?.fresh(self.turn)
                case "say": self.say(args, lang)
                case "hush": self.hush()
                case "stop":
                    self.close()
                    if args["text"] as? String ?? "" != "" { self.say(args, lang) }
                default: return reply(.failure(PluginFailure("UnknownMethod", method)))
                }
                reply(.success(nil))
            }
        }
    }

    private func tell(_ what: [String: Any]) {
        var x = what
        x["run"] = run
        PluginHost.emit("voice", "heard", x)
    }

    /// Ends it, and says why.
    private func over(_ why: String) {
        queue.async {
            guard self.engine != nil || self.ear != nil else { return self.hush() }
            self.tell(["over": why])
            self.close()
        }
    }

    // MARK: Listening

    private func listen(_ run: Int, _ lang: String, _ apple: Bool, _ names: [String]) {
        close()
        self.run = run
        Task {
            var why = await AVAudioApplication.requestRecordPermission() ? "" : "denied"
            if why == "", await Ears.isOld(lang) {
                let may = await withCheckedContinuation { c in SFSpeechRecognizer.requestAuthorization { c.resume(returning: $0) } }
                if may != .authorized { why = "speech" }
            }
            var ear: Listener?
            if why == "" {
                ear = await Ears.open(lang, apple: apple, names: names, heard: { [weak self] turn, text in
                    self?.queue.async { if self?.run == run { self?.tell(["turn": turn, "text": text]) } }
                }, failed: { [weak self] why in
                    self?.queue.async { if self?.run == run { self?.over(why) } }
                })
                if ear == nil {
                    why = "ears"
                    NSLog("voice: nothing here understands %@", lang)
                }
            }
            self.queue.async {
                guard self.run == run else { ear?.end(); return } // stopped meanwhile
                self.ear = ear
                ear?.fresh(self.turn)
                if why == "" {
                    do { try self.open() } catch {
                        why = "failed"
                        NSLog("voice: no microphone: %@", "\(error)")
                    }
                }
                if why != "" {
                    self.tell(["over": why])
                    self.close()
                }
            }
        }
    }

    private func open() throws {
        let session = AVAudioSession.sharedInstance()
        try session.setCategory(.playAndRecord, mode: .voiceChat, options: [.defaultToSpeaker, .allowBluetoothHFP])
        try session.setActive(true)
        let engine = AVAudioEngine(), input = engine.inputNode
        do { try input.setVoiceProcessingEnabled(true) } catch {
            #if !targetEnvironment(simulator)
            throw error
            #endif
        }
        player = AVAudioPlayerNode()
        engine.attach(player)
        engine.connect(player, to: engine.mainMixerNode, format: sound)
        let format = input.outputFormat(forBus: 0)
        guard format.sampleRate > 0, format.channelCount > 0 else { throw PluginFailure("NoDevice", "no microphone") }
        input.installTap(onBus: 0, bufferSize: 2048, format: format) { [weak ear] x, _ in ear?.feed(x) }
        engine.prepare()
        try engine.start()
        self.engine = engine
    }

    /// The headphones were put on, or something else changed the sound.
    private func moved(_ of: AVAudioEngine?) {
        guard let engine, of === engine, !engine.isRunning else { return }
        let n = saying.n
        hush()
        shut()
        do { try open() } catch {
            NSLog("voice: no microphone any more: %@", "\(error)")
            tell(["over": "failed"])
            return close()
        }
        if n != 0 { tell(["said": n]) }
    }

    private func shut() {
        engine?.inputNode.removeTap(onBus: 0)
        engine?.stop()
        engine = nil
    }

    private func close() {
        hush()
        run = 0
        ear?.end()
        ear = nil
        guard engine != nil else { return }
        shut()
        rest()
    }

    /// Music that was playing goes on.
    private func rest() { try? AVAudioSession.sharedInstance().setActive(false, options: .notifyOthersOnDeactivation) }

    // MARK: Speaking

    private func say(_ args: [String: Any], _ lang: String) {
        hush()
        let all = Self.voices(lang), id = args["voice"] as? String ?? "", words = AVSpeechUtterance(string: args["text"] as? String ?? "")
        words.voice = all.first { $0.identifier == id } ?? all.first
        saying = Saying(n: args["n"] as? Int ?? 0, words: words)
        guard engine != nil else {
            let session = AVAudioSession.sharedInstance()
            try? session.setCategory(.playback, mode: .spokenAudio, options: .duckOthers)
            try? session.setActive(true)
            return speakPlain()
        }
        let converter = Converter(sound)
        mouth.write(words) { [weak self] x in
            guard let self, let x = x as? AVAudioPCMBuffer else { return }
            let part = x.frameLength > 0 ? converter.convert(x) : nil
            self.queue.async {
                guard self.saying.words === words, !self.saying.plain else { return }
                if let part { self.play(part, words) } else if x.frameLength == 0 { self.made(words) }
            }
        }
    }

    private func speakPlain() {
        saying.plain = true
        if let words = saying.words { mouth.speak(words) }
    }

    private func play(_ part: AVAudioPCMBuffer, _ words: AVSpeechUtterance) {
        guard let engine, engine.isRunning else { return }
        saying.open += 1
        saying.some = true
        player.scheduleBuffer(part, completionCallbackType: .dataPlayedBack) { [weak self] _ in
            self?.queue.async {
                guard let self, self.saying.words === words else { return }
                self.saying.open -= 1
                self.done()
            }
        }
        if !player.isPlaying { player.play() }
    }

    /// All of the sound is there. A voice that gives none is played by the system.
    private func made(_ words: AVSpeechUtterance) {
        guard saying.words === words, !saying.made else { return }
        saying.made = true
        if saying.some { return done() }
        let again = AVSpeechUtterance(string: words.speechString)
        again.voice = words.voice
        saying.words = again
        speakPlain()
    }

    private func done() {
        guard saying.made, saying.open == 0 else { return }
        let n = saying.n
        saying = Saying()
        if engine != nil { tell(["said": n]) } else { rest() }
    }

    private func hush() {
        guard saying.words != nil else { return }
        saying = Saying()
        mouth.stopSpeaking(at: .immediate)
        if engine != nil { player.stop() }
    }

    func speechSynthesizer(_ synthesizer: AVSpeechSynthesizer, didFinish words: AVSpeechUtterance) {
        queue.async {
            guard self.saying.words === words else { return }
            if self.saying.plain {
                self.saying.made = true
                self.done()
            } else {
                self.made(words)
            }
        }
    }

    /// The voices of a language, the best first. Taiwan's and Hong Kong's Chinese are other languages here.
    private static func voices(_ lang: String) -> [AVSpeechSynthesisVoice] {
        let base = String(lang.prefix(2)), mine = Ears.locale(lang).identifier(.bcp47), usual = AVSpeechSynthesisVoice(language: mine)?.identifier
        func rank(_ v: AVSpeechSynthesisVoice) -> (Int, Int, Int) { (v.quality.rawValue, v.language == mine ? 1 : 0, v.identifier == usual ? 1 : 0) }
        return AVSpeechSynthesisVoice.speechVoices().filter {
            (base == "zh" ? $0.language == "zh-CN" : $0.language.hasPrefix(base + "-")) && !$0.voiceTraits.contains(.isNoveltyVoice) && !$0.identifier.contains("eloquence")
        }.sorted { rank($0) == rank($1) ? $0.name < $1.name : rank($0) > rank($1) }
    }

    private static func quality(_ v: AVSpeechSynthesisVoice) -> String {
        switch v.quality {
        case .premium: return "premium"
        case .enhanced: return "enhanced"
        default: return ""
        }
    }
}
