import AppKit
import WebKit
import UniformTypeIdentifiers
import Darwin

let appVersion = Bundle.main.object(forInfoDictionaryKey: "CFBundleShortVersionString") as? String ?? "—"
let appBuild = Bundle.main.object(forInfoDictionaryKey: "CFBundleVersion") as? String ?? "—"
let storageKey = "rmx.roadmaps.v9"

enum TabCloseChoice: String { case cancel, save, discard }

final class TransparentWebView: WKWebView {
    override var isOpaque: Bool { false }
    private var pinchMonitor: Any?
    private var axis: Bool?
    private var vertical = false
    private var sampledAt: TimeInterval = 0

    func observePinchAxis() {
        allowedTouchTypes.insert(.indirect)
        pinchMonitor = NSEvent.addLocalMonitorForEvents(matching: [.gesture, .magnify]) { [weak self] event in
            guard let self, let window = self.window, event.window === window else { return event }
            if event.type == .gesture {
                let fingers = Array(event.touches(matching: .touching, in: nil).filter { !$0.isResting })
                if fingers.count == 2 {
                    let a = fingers[0].normalizedPosition, b = fingers[1].normalizedPosition
                    let size = fingers[0].deviceSize
                    self.vertical = abs(a.y-b.y)*size.height > abs(a.x-b.x)*size.width*1.12
                    self.sampledAt = event.timestamp
                } else { self.sampledAt = 0 }
                return event
            }
            let point = self.convert(event.locationInWindow, from: nil)
            if event.phase.contains(.began) || self.axis == nil {
                self.axis = self.bounds.contains(point) && self.vertical && event.timestamp-self.sampledAt < 0.25
            }
            let verticalPinch = self.axis == true
            let end = event.phase.contains(.ended) || event.phase.contains(.cancelled)
            if end { self.axis = nil }
            guard verticalPinch else { return event }
            let y = self.isFlipped ? point.y : self.bounds.height-point.y
            let delta = Double(event.magnification)
            guard delta.isFinite else { return event }
            self.evaluateJavaScript("window.dispatchEvent(new CustomEvent('rmx-row-pinch',{detail:{x:\(point.x),y:\(y),delta:\(delta),end:\(end)}}))", completionHandler:nil)
            return nil
        }
    }
}

@main
final class AppDelegate: NSObject, NSApplicationDelegate, NSWindowDelegate, WKNavigationDelegate, WKUIDelegate, WKScriptMessageHandlerWithReply, WKDownloadDelegate, NSMenuItemValidation {
    var window: NSWindow!
    var webView: WKWebView!
    var pageURL: URL!
    var updating = false
    var dirty = false
    var allowClose = false
    var pendingClose = false
    var downloads: [ObjectIdentifier: WKDownload] = [:]
    var downloadTargets: [ObjectIdentifier: (URL, URL)] = [:]
    let instanceGuard = InstanceGuard()
    var dataDirectory: URL!
    var projectsMenu = NSMenu(title: "Проекты")
    var projectCommandsBusy = false
    var activeProjectID: String?
    var glass: GlassHost!
    var chrome: NativeChrome!
    var panelLayout: PanelLayout!
    var diagnosticsEnabled: Bool { dataDirectory != nil && (dataDirectory.path.hasPrefix("/private/tmp/rmx-") || dataDirectory.path.hasPrefix("/tmp/rmx-")) && Bundle.main.object(forInfoDictionaryKey:"RMXDiagnostics") as? Bool == true }
    var availableHeight: CGFloat { panelLayout?.availableHeight ?? 774 }
    var accessibilityObserver: NSObjectProtocol?
    lazy var workspaceStore = WorkspaceStore(directory: dataDirectory)
    lazy var preferencesStore = PreferencesStore(directory: dataDirectory)
    lazy var store = NativeStore(directory: dataDirectory, schemaVersion: 9)
    var dataURL: URL { store.url }

    static func main() {
        let app = NSApplication.shared
        let delegate = AppDelegate()
        app.delegate = delegate
        app.setActivationPolicy(.regular)
        app.run()
        withExtendedLifetime(delegate) {}
    }

    func applicationDidFinishLaunching(_ notification: Notification) {
        let arguments = CommandLine.arguments
        let profileIndex = arguments.firstIndex(of: "--profile-directory")
        let explicitProfile = profileIndex.flatMap { $0 + 1 < arguments.count ? arguments[$0 + 1] : nil } ?? Bundle.main.object(forInfoDictionaryKey: "RMXProfileDirectory") as? String
        if profileIndex != nil && explicitProfile == nil { startupFailure("Не задан каталог тестового профиля"); return }
        if let profile = explicitProfile {
            guard profile.hasPrefix("/") else { startupFailure("Каталог тестового профиля должен иметь полный путь"); return }
            dataDirectory = URL(fileURLWithPath: profile, isDirectory: true).standardizedFileURL.resolvingSymlinksInPath()
        } else {
            // 0.3.0 predates the lifetime lock. Only recognize our known stable copy,
            // never infer profiles of arbitrary QA copies from their bundle identifier.
            if let legacy = Bundle.main.object(forInfoDictionaryKey: "RMXLegacyApplicationPath") as? String,
               let running = NSWorkspace.shared.runningApplications.first(where: { $0.processIdentifier != getpid() && $0.bundleURL?.standardizedFileURL.path == legacy && Bundle(url: $0.bundleURL!)?.object(forInfoDictionaryKey: "CFBundleShortVersionString") as? String == "0.3.0" }) {
                running.activate(options: [.activateAllWindows, .activateIgnoringOtherApps]); explainVersionConflict("0.3.0"); NSApp.terminate(nil); return
            }
            dataDirectory = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0].appendingPathComponent("RM X", isDirectory: true).resolvingSymlinksInPath()
        }
        do {
            guard try instanceGuard.acquire(directory: dataDirectory, onFocus: { [weak self] in self?.focusWindow() }) else {
                instanceGuard.requestFocus()
                // The inode-specific focus notification identifies the real profile owner.
                // Do not guess its version from unrelated applications or QA bundle IDs.
                DispatchQueue.main.asyncAfter(deadline: .now() + 0.15) { self.instanceGuard.requestFocus() }
                DispatchQueue.main.asyncAfter(deadline: .now() + 0.35) { self.instanceGuard.requestFocus(); NSApp.terminate(nil) }
                return
            }
        } catch { startupFailure(error.localizedDescription); return }
        applyAppearanceMode()
        buildMenu()
        pageURL = Bundle.main.url(forResource: "index", withExtension: "html", subdirectory: "Web")!
        let configuration = WKWebViewConfiguration()
        // All durable state belongs to RM X; never use any browser profile.
        configuration.websiteDataStore = .nonPersistent()
        configuration.userContentController.addScriptMessageHandler(self, contentWorld: .page, name: "rmx")
        var bootstrap: [String: Any] = ["version": appVersion, "build": appBuild, "raw": NSNull(), "error": NSNull(), "legacySource": false, "workspace": workspaceStore.load() ?? NSNull(), "scheme": preferencesStore.scheme, "barMaterial": preferencesStore.barMaterial, "appearanceMode": preferencesStore.appearance, "timelinePreferences": preferencesStore.timeline, "nativeChrome": true, "diagnostics": diagnosticsEnabled, "experimentalGlass": Bundle.main.object(forInfoDictionaryKey: "RMXExperimentalGlassGantt") as? Bool ?? false]
        do {
            let loaded=try store.loadCompatible(previousSchemas:[8,7,6,5,4,3,2])
            let bytes=loaded.data
            bootstrap["legacySource"] = loaded.legacy
            if let bytes {
                guard let text = String(data: bytes, encoding: .utf8) else { throw nativeError("Файл сохранения не является UTF-8. Используйте импорт резервной копии.") }
                bootstrap["raw"] = text
            }
        } catch { bootstrap["error"] = error.localizedDescription }
        let json = String(data: try! JSONSerialization.data(withJSONObject: bootstrap, options: [.fragmentsAllowed]), encoding: .utf8)!
        let script = """
        (() => {
          const initial = \(json);
          const cache = new Map(initial.raw === null ? [] : [['rmx.roadmaps.v9', initial.raw]]);
          if (initial.workspace) cache.set('rmx.workspace.v1', initial.workspace);
          const call = (op, args = {}) => window.webkit.messageHandlers.rmx.postMessage({op, ...args});
          if (!crypto.randomUUID) Object.defineProperty(crypto, 'randomUUID', {value: () => {
            const b = crypto.getRandomValues(new Uint8Array(16)); b[6] = (b[6] & 15) | 64; b[8] = (b[8] & 63) | 128;
            const h = [...b].map(x => x.toString(16).padStart(2, '0')).join('');
            return h.slice(0,8)+'-'+h.slice(8,12)+'-'+h.slice(12,16)+'-'+h.slice(16,20)+'-'+h.slice(20);
          }});
          window.rmxNative = Object.freeze({
            version: initial.version,
            build: initial.build,
            loadError: initial.error,
            legacySource: initial.legacySource,
            scheme: initial.scheme,
            setScheme: value => call('scheme',{value}),
            barMaterial: initial.barMaterial,
            setBarMaterial: value => call('bar-material',{value}),
            appearanceMode: initial.appearanceMode,
            timelinePreferences: initial.timelinePreferences,
            setTimelinePreferences: value => call('timeline-preferences', {value}),
            experimentalGlass: initial.experimentalGlass,
            nativeChrome: initial.nativeChrome,
            diagnostics: initial.diagnostics,
            focusChrome: () => {call('focus-chrome').catch(() => {});},
            checkUpdate: () => call('check-update'),
            installUpdate: version => call('install-update',{version}),
            setAppearance: mode => call('appearance', {mode}),
            storage: {getItem: key => cache.get(key) ?? null, setItem: (key,value) => cache.set(key,value)},
            save: async (text, expected) => {await call('save', {text, expected:initial.legacySource?null:expected}); initial.legacySource=false; initial.error = null; cache.set('rmx.roadmaps.v9',text);},
            updateWorkspace: (text, projects, activeId, busy, layout, persist) => call('workspace', {text, projects, activeId, busy, layout, persist}),
            showProjects: anchor => {call('projects-menu', {anchor}).catch(() => {});},
            ready: () => {call('ready').catch(() => {});},
            confirmCloseProject: name => call('confirm-tab-close', {name}),
            importFile: () => call('import'),
            filterOptions: options => call('filters', {options}),
            saveFile: (text, name, mime) => call('export', {text,name,mime}),
            saveBytes: (base64, name, mime) => call('export', {base64,name,mime}),
            setDirty: (value, canSave) => {call('dirty', {value, canSave}).catch(() => {});}
          });
        })();
        """
        configuration.userContentController.addUserScript(WKUserScript(source: script, injectionTime: .atDocumentStart, forMainFrameOnly: true))
        let plannerView = TransparentWebView(frame: .zero, configuration: configuration)
        plannerView.observePinchAxis()
        webView = plannerView
        webView.underPageBackgroundColor = .clear
        webView.navigationDelegate = self
        webView.uiDelegate = self
        window = NSWindow(contentRect: NSRect(x: 0, y: 0, width: 1320, height: 880), styleMask: [.titled, .closable, .miniaturizable, .resizable, .fullSizeContentView], backing: .buffered, defer: false)
        window.title = "RM X"
        window.minSize = NSSize(width: 1000, height: 400)
        window.isReleasedWhenClosed = false
        window.delegate = self
        window.titleVisibility = .hidden
        window.titlebarAppearsTransparent = true
        window.titlebarSeparatorStyle = .none
        window.isOpaque = false; window.backgroundColor = .clear
        glass = GlassHost(); glass.material = .sidebar; glass.blendingMode = .behindWindow; glass.state = .followsWindowActiveState
        window.contentView = glass
        webView.translatesAutoresizingMaskIntoConstraints = false; glass.addSubview(webView)
        webView.wantsLayer = true; webView.layer?.cornerRadius = 12; webView.layer?.masksToBounds = true
        chrome = NativeChrome(in: glass)
        panelLayout = PanelLayout(window:window,root:glass,panel:webView,chrome:chrome)
        panelLayout.viewportChanged = { [weak self] height in
            self?.webView.evaluateJavaScript("window.dispatchEvent(new CustomEvent('rmx-viewport',{detail:{height:\(height)}}));",completionHandler:nil)
        }
        chrome.command = { [weak self] action in self?.sendCommand(action) }
        glass.appearanceChanged = { [weak self] in self?.updateAppearance() }
        accessibilityObserver = NSWorkspace.shared.notificationCenter.addObserver(forName: NSWorkspace.accessibilityDisplayOptionsDidChangeNotification, object: nil, queue: .main) { [weak self] _ in self?.updateAppearance() }
        updateAppearance()
        let frameName = "RMXMainWindow:" + dataDirectory.path
        if !window.setFrameUsingName(frameName) { window.center() }
        window.setFrameAutosaveName(frameName)
        window.makeKeyAndOrderFront(nil)
        webView.loadFileURL(pageURL, allowingReadAccessTo: pageURL.deletingLastPathComponent())
        NSApplication.shared.activate(ignoringOtherApps: true)
    }

    func focusWindow() {
        if let modal = NSApp.modalWindow { modal.makeKeyAndOrderFront(nil); NSApp.activate(ignoringOtherApps: true); return }
        window?.deminiaturize(nil); window?.makeKeyAndOrderFront(nil)
        NSApp.activate(ignoringOtherApps: true)
    }
    func explainVersionConflict(_ version:String) {
        let alert=NSAlert();alert.messageText="Уже открыта другая версия RM X"
        alert.informativeText="Сейчас открыта версия \(version). Чтобы открыть \(appVersion), сохраните работу и завершите текущую через меню RM X → Завершить RM X."
        alert.addButton(withTitle:"Понятно");alert.runModal()
    }
    func startupFailure(_ message: String) {
        let alert = NSAlert(); alert.messageText = "Не удалось открыть RM X"; alert.informativeText = message; alert.runModal(); NSApp.terminate(nil)
    }
    func flushWorkspace() -> Bool {
        do { try workspaceStore.flush(); return true }
        catch { let alert = NSAlert(); alert.messageText = "Не удалось сохранить вкладки"; alert.informativeText = error.localizedDescription; alert.runModal(); return false }
    }
    func applyAppearanceMode() {
        switch preferencesStore.appearance {
        case "light": NSApp.appearance = NSAppearance(named: .aqua)
        case "dark": NSApp.appearance = NSAppearance(named: .darkAqua)
        default: NSApp.appearance = nil
        }
        updateAppearance()
    }
    func updateAppearance() {
        guard glass != nil else { return }
        let workspace = NSWorkspace.shared
        let contrast = workspace.accessibilityDisplayShouldIncreaseContrast
        let reduce = workspace.accessibilityDisplayShouldReduceTransparency || contrast
        glass.material = reduce ? .windowBackground : .sidebar
        NativePalette.classic = preferencesStore.scheme == "classic"
        let fallback = NativePalette.color(0xf5eef8,0x211a30,in:glass.effectiveAppearance)
        window.isOpaque = reduce; window.backgroundColor = reduce ? fallback : .clear
        glass.wantsLayer = true
        glass.layer?.backgroundColor = reduce ? fallback.cgColor : NSColor.clear.cgColor
        glass.opaqueFallback = reduce ? fallback:nil
        chrome?.refreshAppearance()
        if workspace.accessibilityDisplayShouldReduceMotion { chrome?.cancelTabMotion() }
        let detail: [String: Any] = ["mode":preferencesStore.appearance,"dark": glass.effectiveAppearance.bestMatch(from: [.darkAqua,.aqua]) == .darkAqua,"reduceTransparency":reduce,"increaseContrast":contrast,"reduceMotion":workspace.accessibilityDisplayShouldReduceMotion]
        guard let data = try? JSONSerialization.data(withJSONObject: detail), let json = String(data: data, encoding: .utf8) else { return }
        webView?.evaluateJavaScript("window.dispatchEvent(new CustomEvent('rmx-appearance',{detail:\(json)}));", completionHandler: nil)
    }
    func nativeError(_ message: String) -> NSError { NSError(domain: "RMX", code: 1, userInfo: [NSLocalizedDescriptionKey: message]) }

    func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage, replyHandler: @escaping (Any?, String?) -> Void) {
        guard message.frameInfo.isMainFrame, message.frameInfo.request.url?.isFileURL == true, message.frameInfo.request.url?.standardizedFileURL.path == pageURL.path,
              let body = message.body as? [String: Any], let op = body["op"] as? String else { replyHandler(nil, "Недопустимый источник запроса"); return }
        switch op {
        case "check-update":
            Task { @MainActor in
                do { let next = try await RMUpdate.check(appVersion); replyHandler(next?.version ?? "",nil) }
                catch { replyHandler(nil,"Не удалось проверить обновления") }
            }
        case "install-update":
            guard !updating, !dirty, !pendingClose, let version = body["version"] as? String,
                  Bundle.main.bundleURL.path == "/Applications/RM X.app",
                  !CommandLine.arguments.contains("--profile-directory") else { replyHandler("blocked",nil); return }
            updating = true
            Task { @MainActor in
                defer { updating = false }
                do {
                    guard let next = try await RMUpdate.check(appVersion), next.version == version else { replyHandler("changed",nil);return }
                    let file = try await RMUpdate.stage(next)
                    guard !dirty, !projectCommandsBusy, !pendingClose, downloads.isEmpty else { replyHandler("blocked",nil);return }
                    let prompt=NSAlert()
                    prompt.messageText="Установить RM X "+version+" и закрыть приложение?"
                    prompt.informativeText="После установки откройте RM X из «Программ»."
                    prompt.addButton(withTitle:"Отмена")
                    prompt.addButton(withTitle:"Обновить")
                    guard prompt.runModal() == .alertSecondButtonReturn else { replyHandler("cancelled",nil);return }
                    guard !dirty, !pendingClose, !projectCommandsBusy, flushWorkspace() else { replyHandler("blocked",nil);return }
                    try RMUpdate.swap(file,version:version)
                    replyHandler("started",nil)
                    NSApp.terminate(nil)
                } catch { replyHandler(nil,"Не удалось проверить или установить обновление") }
            }
        case "filters":
            guard NSApp.modalWindow == nil, window.attachedSheet == nil,
                  let options = body["options"] as? [String: Any],
                  let teams = options["teams"] as? [[String: String]], let slots = options["slots"] as? [[String: String]],
                  teams.count <= 1501, slots.count <= 500,
                  (teams + slots).allSatisfy({ $0["key"] != nil && ($0["key"]?.count ?? 0) <= 256 && ($0["name"]?.count ?? 0) <= 500 }),
                  let selectedTeams = options["teamFilters"] as? [String], let selectedSlots = options["slotFilters"] as? [String] else { replyHandler(nil, "Не удалось открыть фильтры"); return }
            let filters = NativeFilterDialog(teams: teams, slots: slots, selectedTeams: selectedTeams, selectedSlots: selectedSlots, teamsNone: options["teamFiltersNone"] as? Bool ?? false, slotsNone: options["slotFiltersNone"] as? Bool ?? false)
            chrome.beginModal();defer{chrome.endModal()}
            replyHandler(filters.run(for: window), nil)
        case "workspace":
            do {
                guard let text = body["text"] as? String, let projects = body["projects"] as? [[String: String]], projects.allSatisfy({ $0["id"] != nil && $0["name"] != nil }) else { throw nativeError("Некорректный список проектов") }
                if let layout = body["layout"] as? [String:Any],let height=layout["height"] as? Double,let natural=layout["naturalHeight"] as? Double,let editorHeight=layout["editorHeight"] as? Double,[height,natural,editorHeight].allSatisfy({$0.isFinite}) {
                    panelLayout.update(height:height,natural:natural,editor:layout["editorOpen"] as? Bool ?? false,editorHeight:editorHeight)
                }
                if body["persist"] as? Bool != false { try workspaceStore.update(text) }
                let workspace = try JSONSerialization.jsonObject(with: Data(text.utf8)) as? [String: Any]
                updateProjectsMenu(projects, active: body["activeId"] as? String, recent: workspace?["recentIds"] as? [String] ?? [], busy: body["busy"] as? Bool ?? true)
                chrome.update(projects: projects, open: workspace?["openIds"] as? [String] ?? [], active: body["activeId"] as? String, busy: body["busy"] as? Bool ?? true)
                replyHandler(true, nil)
            } catch { replyHandler(nil, error.localizedDescription) }
        case "focus-chrome": window.makeFirstResponder(chrome.primaryFocusTarget ?? webView); replyHandler(true, nil)
        case "confirm-tab-close":
            guard NSApp.modalWindow == nil, window.attachedSheet == nil,
                  let name = body["name"] as? String, !name.isEmpty, name.count <= 200 else {
                replyHandler(nil, "Нельзя открыть подтверждение закрытия"); return
            }
            chrome.beginModal(); defer { chrome.endModal() }
            replyHandler(tabCloseChoice(name).rawValue, nil)
        case "timeline-preferences":
            do { guard let value = body["value"] as? [String:Any] else { throw nativeError("Некорректные настройки шкалы") };try preferencesStore.setTimeline(value);replyHandler(true,nil) }
            catch { replyHandler(nil,error.localizedDescription) }
        case "scheme":
            do { try preferencesStore.setScheme(body["value"] as? String ?? ""); updateAppearance(); replyHandler(true,nil) }
            catch { replyHandler(nil,error.localizedDescription) }
        case "bar-material":
            do { try preferencesStore.setBarMaterial(body["value"] as? String ?? ""); replyHandler(true,nil) }
            catch { replyHandler(nil,error.localizedDescription) }
        case "appearance":
            do { guard let mode = body["mode"] as? String else { throw nativeError("Не задано оформление") }; try preferencesStore.setAppearance(mode); applyAppearanceMode(); replyHandler(true, nil) }
            catch { replyHandler(nil, error.localizedDescription) }
        case "ready": updateAppearance(); updateViewport(); replyHandler(true, nil)
        case "projects-menu":
            replyHandler(true, nil)
            let anchor = body["anchor"] as? [String: Double] ?? [:]
            let point = NSPoint(x: max(0,min(anchor["x"] ?? 0,webView.bounds.width)), y: max(0,min(webView.bounds.height - (anchor["y"] ?? 0),webView.bounds.height)))
            DispatchQueue.main.async { self.projectsMenu.popUp(positioning: nil, at: point, in: self.webView) }
        case "dirty": dirty = body["value"] as? Bool ?? true; window.isDocumentEdited = dirty; chrome.setDirty(dirty, canSave: body["canSave"] as? Bool); replyHandler(true, nil)
        case "save":
            do {
                guard let text = body["text"] as? String else { throw nativeError("Нет данных для сохранения") }
                try store.save(text, expected: body["expected"] as? String)
                replyHandler(true, nil)
            } catch { replyHandler(nil, error.localizedDescription) }
        case "import":
            let panel = NSOpenPanel()
            panel.title = "Импорт резервной копии RM X"
            panel.allowedContentTypes = [.json]
            panel.allowsMultipleSelection = false
            panel.canChooseDirectories = false
            presentPanel(panel) { response in
                guard response == .OK, let url = panel.url else { replyHandler(["cancelled": true], nil); return }
                do {
                    let data = try NativeStore.readPlan(url)
                    guard data.count <= 5_000_000, let text = String(data: data, encoding: .utf8) else { throw self.nativeError("Нужен JSON в UTF-8 размером до 5 МБ") }
                    replyHandler(["text": text], nil)
                } catch { replyHandler(nil, error.localizedDescription) }
            }
        case "export":
            if body["mime"] as? String == ExcelSaveRequest.mime {
                saveExcel(body, replyHandler: replyHandler)
                return
            }
            do {
                let bytes: Data
                if let text = body["text"] as? String { bytes = Data(text.utf8) }
                else if let base64 = body["base64"] as? String, let data = Data(base64Encoded: base64) { bytes = data }
                else { throw nativeError("Нет данных для экспорта") }
                let name = (body["name"] as? String ?? "rm-x-backup.json") as NSString
                let panel = savePanel(name: name.lastPathComponent)
                presentPanel(panel) { response in
                    guard response == .OK, let url = panel.url else { replyHandler(["cancelled": true], nil); return }
                    do { try bytes.write(to: url, options: [.atomic]); replyHandler(["saved": true], nil) }
                    catch { replyHandler(nil, error.localizedDescription) }
                }
            } catch { replyHandler(nil, error.localizedDescription) }
        default: replyHandler(nil, "Неизвестное действие")
        }
    }

    func presentPanel(_ panel: NSSavePanel, completion: (NSApplication.ModalResponse) -> Void) {
        // A file dialog is independent too: never enlarge or reposition the planner.
        chrome.beginModal();defer{chrome.endModal()}
        completion(panel.runModal())
    }
    func savePanel(name: String) -> NSSavePanel {
        let panel = NSSavePanel()
        panel.title = "Экспорт из RM X"
        panel.nameFieldStringValue = name
        panel.canCreateDirectories = true
        if let type = UTType(filenameExtension: (name as NSString).pathExtension) { panel.allowedContentTypes = [type] }
        return panel
    }

    func saveExcel(_ body: [String: Any], replyHandler: @escaping (Any?, String?) -> Void) {
        do {
            let request = try ExcelSaveRequest(body)
            guard NSApp.modalWindow == nil, window.attachedSheet == nil else {
                throw ExcelSaveRequest.failure("Сначала закройте открытый диалог")
            }
            guard let type = UTType(filenameExtension: "xlsx") else {
                throw ExcelSaveRequest.failure("macOS не распознаёт формат Excel")
            }
            let panel = NSSavePanel()
            panel.title = "Скачать Excel"
            panel.nameFieldStringValue = request.filename
            panel.allowedContentTypes = [type]
            panel.canCreateDirectories = true
            chrome.beginModal()
            panel.beginSheetModal(for: window) { response in
                self.chrome.endModal()
                guard response == .OK else { request.reply(to: nil, using: replyHandler); return }
                guard let url = panel.url else { replyHandler(nil, "Не выбрано место для файла Excel"); return }
                request.reply(to: url, using: replyHandler)
            }
        } catch {
            replyHandler(nil, error.localizedDescription)
        }
    }

    func webView(_ webView: WKWebView, decidePolicyFor navigationAction: WKNavigationAction, decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        guard let url = navigationAction.request.url else { decisionHandler(.cancel); return }
        if navigationAction.shouldPerformDownload && (url.scheme == "blob" || url.isFileURL) { decisionHandler(.download); return }
        decisionHandler(url.isFileURL && url.standardizedFileURL.path == pageURL.path ? .allow : .cancel)
    }
    func webView(_ webView: WKWebView, navigationAction: WKNavigationAction, didBecome download: WKDownload) { downloads[ObjectIdentifier(download)] = download; download.delegate = self }
    func download(_ download: WKDownload, decideDestinationUsing response: URLResponse, suggestedFilename: String, completionHandler: @escaping (URL?) -> Void) {
        let panel = savePanel(name: (suggestedFilename as NSString).lastPathComponent)
        presentPanel(panel) { result in
            guard result == .OK, let destination = panel.url else { completionHandler(nil); return }
            let temporary = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
            self.downloadTargets[ObjectIdentifier(download)] = (temporary, destination)
            completionHandler(temporary)
        }
    }
    func downloadDidFinish(_ download: WKDownload) {
        defer { downloads.removeValue(forKey: ObjectIdentifier(download)) }
        guard let (temporary, destination) = downloadTargets.removeValue(forKey: ObjectIdentifier(download)) else { return }
        defer { try? FileManager.default.removeItem(at: temporary) }
        do { try Data(contentsOf: temporary).write(to: destination, options: [.atomic]) }
        catch { let alert = NSAlert(); alert.messageText = "Не удалось сохранить выгрузку"; alert.informativeText = error.localizedDescription; alert.runModal() }
    }
    func download(_ download: WKDownload, didFailWithError error: Error, resumeData: Data?) {
        downloads.removeValue(forKey: ObjectIdentifier(download))
        if let (temporary, _) = downloadTargets.removeValue(forKey: ObjectIdentifier(download)) { try? FileManager.default.removeItem(at: temporary) }
    }
    func webView(_ webView: WKWebView, runOpenPanelWith parameters: WKOpenPanelParameters, initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping ([URL]?) -> Void) {
        let panel = NSOpenPanel(); panel.canChooseDirectories = false; panel.allowsMultipleSelection = parameters.allowsMultipleSelection
        presentPanel(panel) { response in completionHandler(response == .OK ? panel.urls : nil) }
    }
    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
        let alert = NSAlert(); alert.messageText = "Окно RM X было остановлено системой"; alert.informativeText = "Сохранённые планы остаются в данных приложения. Перезапустите RM X. Несохранённые изменения могут быть потеряны."; alert.runModal()
    }

    func tabCloseChoice(_ name: String) -> TabCloseChoice {
        let alert = NSAlert()
        alert.messageText = "Закрыть вкладку «\(name)»?"
        alert.informativeText = "В проекте есть несохранённые изменения."
        let cancel = alert.addButton(withTitle: "Отмена")
        let save = alert.addButton(withTitle: "Сохранить и закрыть")
        let discard = alert.addButton(withTitle: "Закрыть без сохранения")
        save.keyEquivalent = ""
        discard.keyEquivalent = ""
        cancel.keyEquivalent = "\r"
        cancel.keyEquivalentModifierMask = []
        alert.window.defaultButtonCell = cancel.cell as? NSButtonCell
        let escapeMonitor = NSEvent.addLocalMonitorForEvents(matching: .keyDown) { event in
            guard event.keyCode == 53, NSApp.modalWindow === alert.window else { return event }
            NSApp.stopModal(withCode: .alertFirstButtonReturn)
            alert.window.orderOut(nil)
            return nil
        }
        defer { if let escapeMonitor { NSEvent.removeMonitor(escapeMonitor) } }
        switch alert.runModal() {
        case .alertSecondButtonReturn: return .save
        case .alertThirdButtonReturn: return .discard
        default: return .cancel
        }
    }

    func closeChoice() -> NSApplication.ModalResponse {
        let alert = NSAlert(); alert.messageText = "Сохранить изменения в RM X?"
        alert.informativeText = "Можно сохранить все изменения в открытых и закрытых проектах и в библиотеке перед выходом."
        let save = alert.addButton(withTitle: "Сохранить всё и выйти")
        let discard = alert.addButton(withTitle: "Закрыть без сохранения")
        let cancel = alert.addButton(withTitle: "Отмена")
        save.keyEquivalent = ""
        discard.keyEquivalent = ""
        cancel.keyEquivalent = "\r"
        cancel.keyEquivalentModifierMask = []
        alert.window.defaultButtonCell = cancel.cell as? NSButtonCell
        let escapeMonitor = NSEvent.addLocalMonitorForEvents(matching: .keyDown) { event in
            guard event.keyCode == 53, NSApp.modalWindow === alert.window else { return event }
            NSApp.stopModal(withCode: .alertThirdButtonReturn)
            alert.window.orderOut(nil)
            return nil
        }
        defer { if let escapeMonitor { NSEvent.removeMonitor(escapeMonitor) } }
        return alert.runModal()
    }
    func saveBeforeClose(_ completion: @escaping (Bool) -> Void) {
        pendingClose = true
        Task { @MainActor in
            do {
                let value = try await webView.callAsyncJavaScript("return await window.rmxSaveForClose();", arguments: [:], in: nil, contentWorld: .page)
                pendingClose = false; completion(value as? Bool == true)
            } catch { pendingClose = false; completion(false) }
        }
    }
    func applicationShouldTerminate(_ sender: NSApplication) -> NSApplication.TerminateReply {
        if !instanceGuard.ownsProfile { return .terminateNow }
        guard flushWorkspace() else { return .terminateCancel }
        if allowClose || !dirty { return .terminateNow }
        if pendingClose { return .terminateCancel }
        switch closeChoice() {
        case .alertFirstButtonReturn:
            saveBeforeClose { saved in sender.reply(toApplicationShouldTerminate: saved) }; return .terminateLater
        case .alertSecondButtonReturn: return .terminateNow
        default: return .terminateCancel
        }
    }
    func updateViewport() {
        panelLayout?.resizePanel()
        webView?.evaluateJavaScript("window.dispatchEvent(new CustomEvent('rmx-viewport',{detail:{height:\(availableHeight)}}));",completionHandler:nil)
    }
    func windowWillResize(_ sender:NSWindow,to frameSize:NSSize)->NSSize { panelLayout?.constrainedSize(frameSize) ?? frameSize }
    func windowWillEnterFullScreen(_ notification:Notification) { panelLayout?.setFullscreen(true) }
    func windowDidExitFullScreen(_ notification:Notification) { panelLayout?.setFullscreen(false) }
    func windowDidFailToEnterFullScreen(_ window:NSWindow) { panelLayout?.setFullscreen(false) }
    func windowDidChangeScreen(_ notification:Notification) { panelLayout?.screenChanged() }
    func windowDidResize(_ notification:Notification) { panelLayout?.windowResized() }
    func windowShouldClose(_ sender: NSWindow) -> Bool {
        guard flushWorkspace() else { return false }
        if allowClose || !dirty { return true }
        if pendingClose { return false }
        switch closeChoice() {
        case .alertFirstButtonReturn:
            saveBeforeClose { saved in if saved { self.allowClose = true; self.window.close() } }; return false
        case .alertSecondButtonReturn: allowClose = true; return true
        default: return false
        }
    }
    func applicationShouldTerminateAfterLastWindowClosed(_ sender: NSApplication) -> Bool { true }
    func applicationShouldHandleReopen(_ sender: NSApplication, hasVisibleWindows flag: Bool) -> Bool { focusWindow(); return true }

    func validateMenuItem(_ menuItem:NSMenuItem)->Bool {
        if menuItem.action == #selector(saveCommand) {
            menuItem.title = activeProjectID == nil ? "Сохранить библиотеку" : "Сохранить проект"
            menuItem.toolTip = activeProjectID == nil ? "Сохранить папки, размещение и удаления проектов" : "Сохранить изменения только открытого проекта"
            return chrome?.canSave == true && NSApp.modalWindow == nil
        }
        if menuItem.action == #selector(exportExcelCommand) {
            return activeProjectID != nil && !projectCommandsBusy && NSApp.modalWindow == nil && window?.attachedSheet == nil
        }
        return true
    }
    @objc func saveCommand() { sendCommand("save") }
    @objc func importCommand() { sendCommand("import") }
    @objc func exportCommand() { sendCommand("export") }
    @objc func exportExcelCommand() { sendCommand("export-excel") }
    func sendCommand(_ command: Any) {
        guard webView != nil, let data = try? JSONSerialization.data(withJSONObject: command, options: [.fragmentsAllowed]), let json = String(data: data, encoding: .utf8) else { return }
        webView.evaluateJavaScript("window.dispatchEvent(new CustomEvent('rmx-command',{detail:\(json)}));", completionHandler: nil)
    }
    @objc func projectCommand(_ sender: NSMenuItem) {
        guard !projectCommandsBusy else { return }
        if let id = sender.representedObject as? String { sendCommand(["action":"open-project", "id":id]) }
        else { sendCommand(["action":sender.tag == 1 ? "new-roadmap" : sender.tag == 3 ? "all-projects" : "close-project"]) }
    }
    func updateProjectsMenu(_ projects: [[String: String]], active: String?, recent: [String], busy: Bool) {
        activeProjectID = active
        projectCommandsBusy = busy
        projectsMenu.removeAllItems(); projectsMenu.autoenablesItems = false
        let create = projectsMenu.addItem(withTitle: "Новый проект…", action: #selector(projectCommand(_:)), keyEquivalent: "n")
        create.target = self; create.tag = 1; create.isEnabled = !busy
        projectsMenu.addItem(.separator())
        let heading = projectsMenu.addItem(withTitle: "Недавние", action: nil, keyEquivalent: ""); heading.isEnabled = false
        for id in recent.prefix(8) {
            guard let project = projects.first(where: { $0["id"] == id }) else { continue }
            let item = projectsMenu.addItem(withTitle: project["name"]!, action: #selector(projectCommand(_:)), keyEquivalent: "")
            item.target = self; item.representedObject = project["id"]; item.state = project["id"] == active ? .on : .off; item.isEnabled = !busy
        }
        projectsMenu.addItem(.separator())
        let all = projectsMenu.addItem(withTitle: "Все проекты…", action: #selector(projectCommand(_:)), keyEquivalent: "")
        all.target = self; all.tag = 3; all.isEnabled = !busy
        let close = projectsMenu.addItem(withTitle: "Закрыть вкладку", action: #selector(projectCommand(_:)), keyEquivalent: "w")
        close.target = self; close.isEnabled = !busy && active != nil
    }
    @objc func preferencesCommand() { sendCommand("preferences") }
    @objc func about() {
        let alert=NSAlert();alert.messageText="RM X";alert.informativeText="Версия \(appVersion) (сборка \(appBuild)) · локальное приложение\n\n"+Bundle.main.bundleURL.path
        alert.icon=NSApp.applicationIconImage;alert.addButton(withTitle:"Готово")
        alert.runModal()
    }
    @objc func diagnosticCommand(_ sender:NSMenuItem) {
        guard diagnosticsEnabled,let detail=sender.representedObject as? [String:Any] else{return};sendCommand(detail)
    }
    @objc func diagnosticSize(_ sender:NSMenuItem) {
        guard diagnosticsEnabled,let size=sender.representedObject as? [Double],size.count==2 else{return}
        var frame=window.frame;let top=frame.maxY;frame.size=NSSize(width:size[0],height:size[1]);frame.origin.y=top-frame.height
        if let visible=window.screen?.visibleFrame{frame.origin.y=max(visible.minY,min(frame.origin.y,visible.maxY-frame.height));frame.origin.x=max(visible.minX,min(frame.origin.x,visible.maxX-frame.width))}
        window.setFrame(frame,display:true)
    }
    @objc func diagnosticSnapshot() {
        guard diagnosticsEnabled else{return}
        let config=WKSnapshotConfiguration();config.rect=webView.bounds;config.afterScreenUpdates=true
        webView.takeSnapshot(with:config){[weak self] image,error in
            guard let self,let data=image?.tiffRepresentation,let png=NSBitmapImageRep(data:data)?.representation(using:.png,properties:[:])else{return}
            let directory=self.dataDirectory.appendingPathComponent("visual-evidence",isDirectory:true)
            let stem="capture-"+String(Int(Date().timeIntervalSince1970*1000))+"-"+UUID().uuidString.prefix(6)
            do{try FileManager.default.createDirectory(at:directory,withIntermediateDirectories:true);try png.write(to:directory.appendingPathComponent(stem+".png"),options:.atomic)}catch{return}
            let frame=self.window.frame,web=self.webView.frame
            self.webView.evaluateJavaScript("JSON.stringify({...window.rmxMeasure?.(), runtimeVersion: window.rmxNative.version, runtimeBuild: window.rmxNative.build})"){value,error in
                let dom=(value as? String).flatMap{try?JSONSerialization.jsonObject(with:Data($0.utf8))} ?? [:]
                let result:[String:Any]=["version":appVersion,"build":appBuild,"bundle":Bundle.main.bundleURL.path,"profile":self.dataDirectory.path,"mainFrame":["x":frame.minX,"y":frame.minY,"width":frame.width,"height":frame.height],"webFrame":["x":web.minX,"y":web.minY,"width":web.width,"height":web.height],"dom":dom,"chrome":self.chrome.diagnosticGeometry(in:self.glass),"systemReduceMotion":NSWorkspace.shared.accessibilityDisplayShouldReduceMotion]
                if let bytes=try?JSONSerialization.data(withJSONObject:result,options:[.prettyPrinted,.sortedKeys]){try?bytes.write(to:directory.appendingPathComponent(stem+".json"),options:.atomic)}
            }
        }
    }
    func buildMenu() {
        let main = NSMenu(); NSApp.mainMenu = main
        let appItem = NSMenuItem(); main.addItem(appItem); let appMenu = NSMenu(); appItem.submenu = appMenu
        appMenu.addItem(withTitle: "О RM X", action: #selector(about), keyEquivalent: "").target = self
        appMenu.addItem(withTitle: "Настройки…", action: #selector(preferencesCommand), keyEquivalent: ",").target = self
        appMenu.addItem(.separator()); appMenu.addItem(withTitle: "Завершить RM X", action: #selector(NSApplication.terminate(_:)), keyEquivalent: "q")
        let fileItem = NSMenuItem(); main.addItem(fileItem); let file = NSMenu(title: "Файл"); fileItem.submenu = file
        for (name,selector,key) in [("Сохранить библиотеку",#selector(saveCommand),"s"),("Восстановить из копии…",#selector(importCommand),"o"),("Создать резервную копию…",#selector(exportCommand),"e")] { file.addItem(withTitle: name, action: selector, keyEquivalent: key).target = self }
        file.addItem(withTitle: "Скачать Excel…", action: #selector(exportExcelCommand), keyEquivalent: "").target = self
        let projectsItem = NSMenuItem(); main.addItem(projectsItem); projectsItem.submenu = projectsMenu
        let editItem = NSMenuItem(); main.addItem(editItem); let edit = NSMenu(title: "Правка"); editItem.submenu = edit
        for (name,selector,key) in [("Отменить",Selector(("undo:")),"z"),("Вырезать",#selector(NSText.cut(_:)),"x"),("Копировать",#selector(NSText.copy(_:)),"c"),("Вставить",#selector(NSText.paste(_:)),"v"),("Выбрать всё",#selector(NSText.selectAll(_:)),"a")] { edit.addItem(withTitle: name, action: selector, keyEquivalent: key) }
        let windowItem = NSMenuItem(); main.addItem(windowItem); let windows = NSMenu(title: "Окно"); windowItem.submenu = windows; NSApp.windowsMenu = windows
        windows.addItem(withTitle: "Свернуть", action: #selector(NSWindow.performMiniaturize(_:)), keyEquivalent: "m")
        if diagnosticsEnabled {
            let item=NSMenuItem();main.addItem(item);let probe=NSMenu(title:"Проверка");item.submenu=probe
            for (index,pair) in [("A · Исходная сетка","original"),("B · Без background-image","no-grid"),("C · Без background-image и выходных","no-offday"),("D · Ровный SVG-слой","fixed")].enumerated() {
                let (title,mode)=pair
                let action=probe.addItem(withTitle:title,action:#selector(diagnosticCommand(_:)),keyEquivalent:String(index+1));action.keyEquivalentModifierMask=[.command,.option];action.target=self;action.representedObject=["action":"diagnostic-grid","mode":mode]
            }
            for (index,value) in [18.0,23.75,34.0625].enumerated() {let action=probe.addItem(withTitle:"Масштаб \(value) px/день",action:#selector(diagnosticCommand(_:)),keyEquivalent:String(index+5));action.keyEquivalentModifierMask=[.command,.option];action.target=self;action.representedObject=["action":"diagnostic-zoom","value":value]}
            for size in [[1000.0,400.0],[1280.0,500.0],[1440.0,850.0]] {let action=probe.addItem(withTitle:"Окно \(Int(size[0])) × \(Int(size[1]))",action:#selector(diagnosticSize(_:)),keyEquivalent:"");action.target=self;action.representedObject=size}
            let capture=probe.addItem(withTitle:"Снимок и геометрия",action:#selector(diagnosticSnapshot),keyEquivalent:"s");capture.keyEquivalentModifierMask=[.command,.option,.shift];capture.target=self
        }
    }
}
