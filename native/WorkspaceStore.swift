import Foundation

final class WorkspaceStore {
    let url: URL
    private var pending: Data?
    private var scheduled: DispatchWorkItem?
    init(directory: URL) { url = directory.appendingPathComponent("workspace-v1.json") }
    func load() -> String? {
        guard let data = try? Data(contentsOf: url), data.count <= 1_000_000 else { return nil }
        return String(data: data, encoding: .utf8)
    }
    func update(_ text: String) throws {
        let data = Data(text.utf8)
        guard data.count <= 1_000_000, let object = try JSONSerialization.jsonObject(with: data) as? [String: Any], object["version"] as? Int == 1 else { throw NativeStore.error("Некорректное состояние вкладок") }
        pending = data
        scheduled?.cancel()
        let item = DispatchWorkItem { [weak self] in try? self?.flush() }
        scheduled = item; DispatchQueue.main.asyncAfter(deadline: .now() + 0.2, execute: item)
    }
    func flush() throws {
        scheduled?.cancel(); scheduled = nil
        guard let data = pending else { return }
        try data.write(to: url, options: [.atomic])
        try FileManager.default.setAttributes([.posixPermissions: 0o600], ofItemAtPath: url.path)
        pending = nil
    }
}
