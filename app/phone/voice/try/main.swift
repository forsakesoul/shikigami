// Hears sentences out of files as if they were spoken into the phone, one turn after the other. See try.sh.
import AVFoundation

let lang = CommandLine.arguments[1], names = CommandLine.arguments[2].split(separator: ",").map(String.init), files = CommandLine.arguments.dropFirst(3)
let how = await Ears.how(lang)
print("how:", how.rawValue)
if how == .fetch { try await Ears.fetch(lang) }
let texts = Texts()
guard let ear = await Ears.open(lang, apple: false, names: names, heard: { texts.put($0, $1) }, failed: { print("failed:", $0) }) else { fatalError("no ear") }

final class Texts: @unchecked Sendable {
    private let lock = NSLock()
    private var all: [Int: (String, Date)] = [:]
    func put(_ turn: Int, _ text: String) { lock.withLock { all[turn] = (text, Date()) } }
    func get(_ turn: Int) -> (String, Date)? { lock.withLock { all[turn] } }
}

for (turn, path) in files.enumerated() {
    ear.fresh(turn)
    let file = try AVAudioFile(forReading: URL(fileURLWithPath: path)), step = AVAudioFrameCount(file.processingFormat.sampleRate / 20)
    func feed(_ x: AVAudioPCMBuffer) async throws { ear.feed(x); try await Task.sleep(for: .milliseconds(50)) }
    while file.framePosition < file.length {
        let x = AVAudioPCMBuffer(pcmFormat: file.processingFormat, frameCapacity: step)!
        try file.read(into: x, frameCount: step)
        try await feed(x)
    }
    let end = Date(), still = AVAudioPCMBuffer(pcmFormat: file.processingFormat, frameCapacity: step)!
    still.frameLength = step
    for _ in 0..<40 { try await feed(still) } // the pause after a sentence
    let got = texts.get(turn)
    print("turn \(turn): \(got?.0 ?? "nothing"), last change \(String(format: "%.1f", got?.1.timeIntervalSince(end) ?? 0)) s after the end")
}
ear.end()
