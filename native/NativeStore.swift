import Foundation
import Darwin

final class NativeStore {
    let directory: URL
    let schemaVersion: Int
    var url: URL { directory.appendingPathComponent("roadmaps-v\(schemaVersion).json") }
    private var baseline: Data?
    private var legacyBaseline: (schemas: [Int], url: URL, data: Data)?
    init(directory: URL, schemaVersion: Int = 2) { self.directory = directory; self.schemaVersion = schemaVersion }
    static func error(_ text: String) -> NSError { NSError(domain: "RMX", code: 1, userInfo: [NSLocalizedDescriptionKey: text]) }
    static func readPlan(_ url: URL) throws -> Data {
        let size = try url.resourceValues(forKeys: [.fileSizeKey]).fileSize ?? 0
        guard size <= 5_000_000 else { throw error("Файл больше 5 МБ") }
        let handle = try FileHandle(forReadingFrom: url)
        defer { try? handle.close() }
        let data = try handle.read(upToCount: 5_000_001) ?? Data()
        guard data.count <= 5_000_000 else { throw error("Файл больше 5 МБ") }
        return data
    }
    func load() throws -> Data? {
        let bytes = FileManager.default.fileExists(atPath: url.path) ? try Self.readPlan(url) : nil
        baseline = bytes
        legacyBaseline = nil
        return bytes
    }
    func loadCompatible(previousSchemas:[Int]) throws -> (data:Data?,legacy:Bool) {
        if let current=try load(){return(current,false)}
        guard let legacy = try readLegacy(previousSchemas) else { return (nil, false) }
        legacyBaseline = (previousSchemas, legacy.url, legacy.data)
        return (legacy.data, true)
    }
    private func readLegacy(_ schemas: [Int]) throws -> (url: URL, data: Data)? {
        for version in schemas {
            let previous=directory.appendingPathComponent("roadmaps-v\(version).json")
            if FileManager.default.fileExists(atPath: previous.path) { return (previous, try Self.readPlan(previous)) }
        }
        return nil
    }
    func save(_ text: String) throws { try save(text, expected: baseline.flatMap { String(data: $0, encoding: .utf8) }) }
    func save(_ text: String, expected: String?) throws {
        guard let data = text.data(using: .utf8), data.count <= 5_000_000,
              let object = try JSONSerialization.jsonObject(with: data) as? [String: Any], object["schemaVersion"] as? Int == schemaVersion, object["roadmaps"] is [Any] else { throw Self.error("Некорректный файл плана или размер больше 5 МБ") }
        try FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true, attributes: [.posixPermissions: 0o700])
        let lockURL = directory.appendingPathComponent("save.lock")
        let lock = lockURL.path.withCString { Darwin.open($0, O_CREAT | O_RDWR, S_IRUSR | S_IWUSR) }
        guard lock >= 0 else { throw Self.error("Не удалось открыть блокировку сохранения") }
        defer { flock(lock, LOCK_UN); Darwin.close(lock) }
        guard flock(lock, LOCK_EX | LOCK_NB) == 0 else { throw Self.error("Другой экземпляр RM X сохраняет план. Повторите сохранение.") }
        let current = FileManager.default.fileExists(atPath: url.path) ? try Self.readPlan(url) : nil
        guard current == baseline || current == data else { throw Self.error("План изменён другим экземпляром RM X. Экспортируйте свои изменения и откройте приложение заново.") }
        guard current == data || current.flatMap({ String(data: $0, encoding: .utf8) }) == expected else { throw Self.error("Открытое окно содержит устаревший план. Экспортируйте изменения и откройте RM X заново.") }
        if current == nil, let legacy = legacyBaseline {
            let latest = try readLegacy(legacy.schemas)
            guard latest?.url == legacy.url && latest?.data == legacy.data else {
                throw Self.error("Исходный файл планов изменился. Экспортируйте свои изменения и откройте RM X заново.")
            }
        }
        if let current, current != data {
            let previous=directory.appendingPathComponent("roadmaps-v\(schemaVersion).previous.json")
            try current.write(to:previous,options:[.atomic])
            try FileManager.default.setAttributes([.posixPermissions:0o600],ofItemAtPath:previous.path)
        }
        try data.write(to: url, options: [.atomic])
        try FileManager.default.setAttributes([.posixPermissions: 0o600], ofItemAtPath: url.path)
        baseline = data
        legacyBaseline = nil
    }
}
