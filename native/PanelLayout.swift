import AppKit

// Main window geometry belongs to the user. Content and modal forms never resize it.
final class PanelLayout {
    let window: NSWindow
    let root: NSView
    let panel: NSView
    var viewportChanged: ((CGFloat) -> Void)?
    private var lastViewport: CGFloat?
    private var layingOut = false
    private var fullscreen = false
    var availableHeight: CGFloat { max(120,panel.bounds.height) }
    init(window: NSWindow, root: NSView, panel: NSView, chrome: NativeChrome) {
        self.window=window;self.root=root;self.panel=panel
        panel.translatesAutoresizingMaskIntoConstraints=false
        NSLayoutConstraint.activate([panel.leadingAnchor.constraint(equalTo:root.leadingAnchor,constant:16),panel.trailingAnchor.constraint(equalTo:root.trailingAnchor,constant:-16),panel.topAnchor.constraint(equalTo:chrome.tabScroll.bottomAnchor),panel.bottomAnchor.constraint(equalTo:root.bottomAnchor,constant:-12)])
        screenChanged()
    }
    func update(height: CGFloat, natural: CGFloat, editor: Bool, editorHeight: CGFloat) { resizePanel() }
    func resizePanel() {
        guard !layingOut else{return};layingOut=true;defer{layingOut=false}
        root.layoutSubtreeIfNeeded()
        let height=availableHeight
        if lastViewport == nil || abs(lastViewport!-height)>0.5 { lastViewport=height;viewportChanged?(height) }
    }
    func constrainedSize(_ proposed:NSSize)->NSSize {
        guard !fullscreen && !window.styleMask.contains(.fullScreen) else{return proposed}
        return NSSize(width:max(window.minSize.width,proposed.width),height:max(window.minSize.height,min(proposed.height,window.screen?.visibleFrame.height ?? 10000)))
    }
    func setFullscreen(_ value:Bool) { fullscreen=value;screenChanged() }
    func windowResized() { resizePanel() }
    func screenChanged() {
        window.maxSize=NSSize(width:window.maxSize.width,height:fullscreen ? (window.screen?.frame.height ?? 10000):(window.screen?.visibleFrame.height ?? 10000))
        resizePanel()
    }
}
