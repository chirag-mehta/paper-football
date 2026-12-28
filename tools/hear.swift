import Foundation
import Speech
import AVFoundation
@main struct Hear {
  static func main() async throws {
    let locale = Locale(identifier: "en_US")
    let probe = SpeechTranscriber(locale: locale, preset: .transcription)
    let status = await AssetInventory.status(forModules: [probe])
    print("status \(status)", await SpeechTranscriber.installedLocales.map(\.identifier))
    _ = try? await AssetInventory.reserve(locale: locale)
    for path in CommandLine.arguments.dropFirst() {
      let t = SpeechTranscriber(locale: locale, preset: .transcription)
      let analyzer = SpeechAnalyzer(modules: [t])
      let file = try AVAudioFile(forReading: URL(fileURLWithPath: path))
      async let text = t.results.reduce(into: "") { $0 += String($1.text.characters) }
      if let last = try await analyzer.analyzeSequence(from: file) { try await analyzer.finalizeAndFinish(through: last) } else { await analyzer.cancelAndFinishNow() }
      print("\((path as NSString).lastPathComponent)\t\(try await text)")
    }
  }
}
