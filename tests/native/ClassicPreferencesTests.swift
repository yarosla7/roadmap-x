import Foundation

@main
struct ClassicPreferencesTests {
    static func main() throws {
        let directory = FileManager.default.temporaryDirectory.appendingPathComponent("rmx-classic-\(UUID().uuidString)")
        try FileManager.default.createDirectory(at: directory, withIntermediateDirectories: false)
        defer { try? FileManager.default.removeItem(at: directory) }

        let fresh = PreferencesStore(directory: directory)
        precondition(fresh.scheme == "classic")
        precondition(!FileManager.default.fileExists(atPath: fresh.url.path))
        try fresh.setAppearance("dark")
        let written = try JSONSerialization.jsonObject(with: Data(contentsOf: fresh.url)) as! [String:Any]
        precondition(written["scheme"] == nil)
        let restarted = PreferencesStore(directory: directory)
        precondition(restarted.scheme == "classic" && restarted.appearance == "dark")
        try restarted.setScheme("vice")
        try restarted.setBarMaterial("glass")
        let explicit = PreferencesStore(directory: directory)
        precondition(explicit.scheme == "vice" && explicit.barMaterial == "glass")
        let partial: [String:Any] = ["version":1,"appearance":"invalid","scheme":"vice"]
        try JSONSerialization.data(withJSONObject:partial).write(to:explicit.url,options:.atomic)
        precondition(PreferencesStore(directory:directory).scheme == "vice")
        let invalid: [String:Any] = ["version":1,"appearance":"light","scheme":"invalid"]
        try JSONSerialization.data(withJSONObject:invalid).write(to:explicit.url,options:.atomic)
        let fallback = PreferencesStore(directory:directory)
        precondition(fallback.scheme == "classic" && fallback.appearance == "light")
        print("PASS: native defaults, persisted choices, missing and malformed settings")
    }
}
