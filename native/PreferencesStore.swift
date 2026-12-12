import Foundation

final class PreferencesStore {
    private(set) var barMaterial = "solid"
    private var savedScheme: String?
    var scheme: String { savedScheme ?? "classic" }
    let url: URL
    private(set) var appearance = "system"
    private(set) var timeline: [String:Any] = ["showNow":true,"yearAnchors":[:]]
    init(directory: URL) {
        url = directory.appendingPathComponent("settings-v1.json")
        if let data = try? Data(contentsOf: url), data.count <= 65536,
           let object = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
           object["version"] as? Int == 1 {
            if let mode = object["appearance"] as? String, ["system","light","dark"].contains(mode) {
                appearance = mode
            }
            if let scheme = object["scheme"] as? String, ["classic","vice"].contains(scheme) {
                savedScheme = scheme
            }
            barMaterial = object["barMaterial"] as? String == "glass" ? "glass" : "solid"
            if let saved = object["timeline"] as? [String:Any] { timeline = saved }
        }
    }
    func setTimeline(_ value:[String:Any]) throws {
        guard let show=value["showNow"] as? Bool,let anchors=value["yearAnchors"] as? [String:String],anchors.count<=301 else { throw NativeStore.error("Некорректные настройки шкалы") }
        let formatter=DateFormatter();formatter.locale=Locale(identifier:"en_US_POSIX");formatter.timeZone=TimeZone(secondsFromGMT:0);formatter.dateFormat="yyyy-MM-dd";formatter.isLenient=false
        for (year,date) in anchors {
            guard date.hasPrefix(year+"-"),let parsed=formatter.date(from:date),formatter.string(from:parsed)==date else { throw NativeStore.error("Некорректная дата спринта") }
        }
        let next:[String:Any]=["showNow":show,"yearAnchors":anchors]
        try write(appearance:appearance,material:barMaterial,timeline:next)
        timeline=next
    }
    func setBarMaterial(_ value:String) throws {
        guard ["solid","glass"].contains(value) else { throw NativeStore.error("Неизвестный вид полос") }
        try write(appearance:appearance, material:value, timeline:timeline)
        barMaterial=value
    }
    private func write(appearance:String,material:String,timeline:[String:Any], schemeOverride:String?=nil) throws {
        var stored: [String:Any] = ["version":1,"appearance":appearance,"barMaterial":material,"timeline":timeline]
        stored["scheme"] = schemeOverride ?? savedScheme
        let bytes = try JSONSerialization.data(withJSONObject:stored)
        guard bytes.count <= 65536 else { throw NativeStore.error("Слишком большой файл настроек") }
        try bytes.write(to:url,options:.atomic)
        try FileManager.default.setAttributes([.posixPermissions:0o600],ofItemAtPath:url.path)
    }
    func setScheme(_ value:String) throws {
        guard ["vice","classic"].contains(value) else { throw NativeStore.error("Неизвестная цветовая схема") }
        try write(appearance:appearance, material:barMaterial, timeline:timeline, schemeOverride:value)
        savedScheme=value
    }
    func setAppearance(_ mode: String) throws {
        guard ["system","light","dark"].contains(mode) else { throw NativeStore.error("Неизвестное оформление") }
        try write(appearance:mode,material:barMaterial,timeline:timeline)
        appearance = mode
    }
}
