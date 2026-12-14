import Foundation
import CryptoKit
import Darwin

enum RMUpdate {
    static let publicKey = "KO5gY8SeYa7uU/ofVwAFsDfoGi3zTqA6JG7kNtWktC8="
    static let repo = "yarosla7/roadmap-x"
    enum Failure: Error { case invalid, network, install }
    struct Release: Decodable {
        let draft, prerelease: Bool
        let tag_name: String
        let assets: [Asset]
    }
    struct Asset: Decodable {
        let name, browser_download_url: String
        let size: Int
        let digest: String?
    }
    struct Package {
        let version, name, url, hash: String
        let size: Int
        var message: Data { Data([repo,"stable",version,name,String(size),hash].joined(separator:"\n").utf8) }
        func verified(_ sig: Data, key: String = publicKey) throws -> Bool {
            guard let raw = Data(base64Encoded:key) else { return false }
            return try Curve25519.Signing.PublicKey(rawRepresentation:raw).isValidSignature(sig, for:message)
        }
        func matches(_ data: Data) -> Bool {
            data.count == size && SHA256.hash(data:data).map{String(format:"%02x",$0)}.joined() == hash
        }
    }
    static func parts(_ v:String) -> [Int]? {
        let pieces = v.components(separatedBy:".")
        let numbers = pieces.compactMap{Int($0)}
        guard pieces.count == 3, numbers.count == 3, numbers.allSatisfy({0...99999999 ~= $0}),
              numbers.map(String.init).joined(separator:".") == v else { return nil }
        return numbers
    }
    static func candidate(_ r:Release, installed:String) -> Package? {
        let v = String(r.tag_name.dropFirst())
        guard !r.draft, !r.prerelease, r.tag_name == "v"+v,
              let current = parts(installed), let next = parts(v), current.lexicographicallyPrecedes(next) else { return nil }
        let name = "RM-X-\(v)-macos-arm64.zip"
        let url = "https://github.com/\(repo)/releases/download/v\(v)/\(name)"
        guard let a = r.assets.first(where:{$0.name == name && $0.browser_download_url == url}),
              (1...100000000).contains(a.size), let digest = a.digest, digest.count == 71,
              digest.hasPrefix("sha256:"), digest.dropFirst(7).allSatisfy({ "0123456789abcdef".contains($0) }),
              r.assets.contains(where:{$0.name == name+".sig" && $0.browser_download_url == url+".sig" && $0.size == 64}) else { return nil }
        return Package(version:v,name:name,url:url,hash:String(digest.dropFirst(7)),size:a.size)
    }
    static func read(_ url:String, limit:Int) async throws -> Data {
        var request = URLRequest(url:URL(string:url)!,cachePolicy:.reloadIgnoringLocalCacheData,timeoutInterval:25)
        request.setValue("RM-X-Updater",forHTTPHeaderField:"User-Agent")
        let session = URLSession(configuration:.ephemeral)
        defer { session.invalidateAndCancel() }
        let (stream,response) = try await session.bytes(for:request)
        guard (response as? HTTPURLResponse)?.statusCode == 200,response.url?.scheme == "https",
              response.expectedContentLength <= limit else { throw Failure.network }
        var result=Data()
        for try await byte in stream {
            if result.count >= limit { throw Failure.invalid }
            result.append(byte)
        }
        return result
    }
    static func check(_ version:String) async throws -> Package? {
        let data = try await read("https://api.github.com/repos/"+repo+"/releases?per_page=100",limit:5000000)
        let releases = try JSONDecoder().decode([Release].self,from:data)
        var best:Package?
        for release in releases {
            if let next = candidate(release,installed:best?.version ?? version) { best = next }
        }
        guard let package = best else { return nil }
        let sig = try await read(package.url+".sig",limit:64)
        guard try package.verified(sig) else { throw Failure.invalid }
        return package
    }
    static func run(_ tool:String,_ args:[String]) throws {
        let p=Process()
        p.executableURL=URL(fileURLWithPath:tool)
        p.arguments=args
        try p.run()
        p.waitUntilExit()
        guard p.terminationStatus == 0 else { throw Failure.install }
    }
    static func validate(_ url:URL,version:String) throws {
        let info = try Data(contentsOf:url.appendingPathComponent("Contents/Info.plist"))
        guard let plist = try PropertyListSerialization.propertyList(from:info,format:nil) as? [String:Any],
              plist["CFBundleIdentifier"] as? String == "local.rmx.planner",
              plist["CFBundleShortVersionString"] as? String == version,
              plist["CFBundleExecutable"] as? String == "RMX",
              plist["RMXProfileDirectory"] == nil else { throw Failure.invalid }
        try run("/usr/bin/codesign",["--verify","--deep","--strict",url.path])
    }
    static func stage(_ package:Package) async throws -> URL {
        let data = try await read(package.url,limit:package.size)
        guard package.matches(data) else { throw Failure.invalid }
        let fm=FileManager.default
        let dir=fm.temporaryDirectory.appendingPathComponent(UUID().uuidString)
        try fm.createDirectory(at:dir,withIntermediateDirectories:false,attributes:[.posixPermissions:0o700])
        do {
            let zip=dir.appendingPathComponent(package.name)
            try data.write(to:zip,options:.withoutOverwriting)
            try run("/usr/bin/ditto",["-x","-k",zip.path,dir.path])
            let app=dir.appendingPathComponent("RM X.app")
            try validate(app,version:package.version)
            try run("/usr/sbin/spctl",["--assess","--type","execute",app.path])
            return app
        } catch { try? fm.removeItem(at:dir); throw error }
    }
    static func swap(_ staged:URL, version:String) throws {
        let installed=Bundle.main.bundleURL
        guard installed.path == "/Applications/RM X.app",installed.resolvingSymlinksInPath()==installed,
              FileManager.default.isWritableFile(atPath:installed.deletingLastPathComponent().path) else { throw Failure.install }
        try validate(staged,version:version)
        guard renamex_np(staged.path,installed.path,UInt32(RENAME_SWAP)) == 0 else { throw Failure.install }
        do { try validate(installed,version:version) }
        catch {
            guard renamex_np(staged.path,installed.path,UInt32(RENAME_SWAP)) == 0 else { throw Failure.install }
            throw error
        }
    }
}
