import Foundation

struct ExcelSaveRequest {
    static let mime = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
    let filename: String
    private let bytes: Data

    init(_ body: [String: Any]) throws {
        guard body["mime"] as? String == Self.mime,
              let name = body["name"] as? String,
              (name as NSString).lastPathComponent == name,
              (name as NSString).pathExtension == "xlsx",
              let base64 = body["base64"] as? String,
              let data = Data(base64Encoded: base64),
              data.starts(with: [0x50, 0x4b, 0x03, 0x04])
        else { throw Self.failure("Некорректный файл Excel") }
        filename = name
        bytes = data
    }

    func reply(to destination: URL?, using reply: (Any?, String?) -> Void) {
        guard let destination else { reply(["cancelled": true], nil); return }
        do {
            try bytes.write(to: destination, options: [.atomic])
            reply(["saved": true], nil)
        } catch {
            reply(nil, error.localizedDescription)
        }
    }

    static func failure(_ message: String) -> NSError {
        NSError(domain: "RMX.ExcelExport", code: 1, userInfo: [NSLocalizedDescriptionKey: message])
    }
}
