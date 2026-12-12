import AppKit
import QuartzCore

enum NativePalette {
    static var classic = false
    // Index the existing semantic pairs by their light token; system-provided colors stay dynamic.
    private static let classicPairs: [UInt32:(UInt32,UInt32)] = [
        0x33263f:(0x20252a,0xf1f3f5), 0x5d5069:(0x46505c,0xd4dae2),
        0x735f83:(0x515c68,0xbec8d3), 0x7551ad:(0x38699d,0xa0c5ff),
        0x644098:(0x174482,0xb9d5ff), 0xffffff:(0xffffff,0x172437),
        0x924d8f:(0x245fc0,0xa7c6ff), 0x8c769f:(0xa2acb6,0x8794a2),
        0xb49ac7:(0x939eaa,0x697684), 0xe7d9ef:(0xdde4eb,0xffffff),
        0xfbf6ff:(0xf5f7fa,0x37414d), 0xfbf7fe:(0xf7f8fa,0x292f36),
        0xf5eef8:(0xf2f3f4,0x1c1f23)
    ]
    static func color(_ light: UInt32, _ dark: UInt32, in appearance: NSAppearance) -> NSColor {
        let pair = classic ? classicPairs[light] ?? (light,dark) : (light,dark)
        let value = appearance.bestMatch(from: [.aqua,.darkAqua]) == .darkAqua ? pair.1 : pair.0
        return NSColor(srgbRed:CGFloat((value>>16)&255)/255,green:CGFloat((value>>8)&255)/255,blue:CGFloat(value&255)/255,alpha:1)
    }
}
// A single inset outline follows keyboard focus without the system's broad glow.
class QuietFocusButton: NSButton {
    private var keyboardFocus = false
    override func becomeFirstResponder() -> Bool {
        keyboardFocus = NSApp.currentEvent?.type == .keyDown
        let accepted = super.becomeFirstResponder()
        needsDisplay = true
        return accepted
    }
    override func resignFirstResponder() -> Bool {
        let accepted = super.resignFirstResponder()
        keyboardFocus = false
        needsDisplay = true
        return accepted
    }
    override func mouseDown(with event: NSEvent) {
        keyboardFocus = false
        needsDisplay = true
        super.mouseDown(with:event)
    }
    override func draw(_ dirtyRect: NSRect) {
        focusRingType = .none
        super.draw(dirtyRect)
        drawKeyboardOutline()
    }
    func drawKeyboardOutline() {
        guard keyboardFocus, window?.firstResponder === self else { return }
        NativePalette.color(0x924d8f,0xdfc1fa,in:effectiveAppearance).setStroke()
        let path = NSBezierPath(roundedRect:bounds.insetBy(dx:0.5,dy:0.5),xRadius:4,yRadius:4)
        path.lineWidth = 1
        path.stroke()
    }
}
final class GlassHost: NSVisualEffectView {
    var appearanceChanged: (() -> Void)?
    var opaqueFallback: NSColor? { didSet { needsDisplay=true } }
    override func viewDidChangeEffectiveAppearance() { super.viewDidChangeEffectiveAppearance(); appearanceChanged?() }
    override func draw(_ dirtyRect:NSRect) { super.draw(dirtyRect);if let opaqueFallback { opaqueFallback.setFill();dirtyRect.fill() } }
}
final class WindowDragRegion: NSView {
    override var isOpaque: Bool { false }
    override func mouseDown(with event: NSEvent) { window?.performDrag(with: event) }
}
final class ProjectTabSurface: NSStackView {
    var selected=false
    private var hovering=false
    private var tracking: NSTrackingArea?
    override var isOpaque: Bool { false }
    override func viewDidChangeEffectiveAppearance(){super.viewDidChangeEffectiveAppearance();needsDisplay=true}
    override func updateTrackingAreas(){if let tracking{removeTrackingArea(tracking)};tracking=NSTrackingArea(rect:bounds,options:[.mouseEnteredAndExited,.activeInKeyWindow,.inVisibleRect],owner:self);addTrackingArea(tracking!);super.updateTrackingAreas()}
    override func mouseEntered(with event:NSEvent){hovering=true;needsDisplay=true}
    override func mouseExited(with event:NSEvent){hovering=false;needsDisplay=true}
    override func draw(_ dirtyRect:NSRect){
        let path=NSBezierPath(roundedRect:bounds.insetBy(dx:0.5,dy:0.5),xRadius:8,yRadius:8)
        if selected{NativePalette.color(0xfbf6ff,0x3b2b4e,in:effectiveAppearance).withAlphaComponent(0.94).setFill();path.fill();NativePalette.color(0xb49ac7,0x82679a,in:effectiveAppearance).setStroke();path.lineWidth=1;path.stroke()}
        else if hovering{NativePalette.color(0xe7d9ef,0xffffff,in:effectiveAppearance).withAlphaComponent(effectiveAppearance.bestMatch(from:[.aqua,.darkAqua]) == .darkAqua ? 0.047:0.45).setFill();path.fill()}
    }
}

final class ProjectButton: QuietFocusButton {
    private var tracking: NSTrackingArea?
    private var hovered = false
    override var acceptsFirstResponder: Bool { isEnabled }
    override var canBecomeKeyView: Bool { isEnabled }
    override func updateTrackingAreas() {
        super.updateTrackingAreas()
        if let tracking { removeTrackingArea(tracking) }
        let area = NSTrackingArea(rect: .zero, options: [.mouseEnteredAndExited, .activeInKeyWindow, .inVisibleRect], owner: self)
        addTrackingArea(area)
        tracking = area
    }
    override func mouseEntered(with event: NSEvent) { hovered = true; needsDisplay = true }
    override func mouseExited(with event: NSEvent) { hovered = false; needsDisplay = true }
    override func draw(_ dirtyRect: NSRect) {
        let ink = NativePalette.color(0x5d5069, 0xddd0e9, in: effectiveAppearance)
        if hovered && isEnabled {
            ink.withAlphaComponent(0.09).setFill()
            NSBezierPath(roundedRect: bounds.insetBy(dx: 1, dy: 1), xRadius: 5, yRadius: 5).fill()
        }
        ink.withAlphaComponent(isEnabled ? 1 : 0.4).setStroke()
        for x in [-8, 2] {
            for y in [-8, 2] {
                let rect = NSRect(x: bounds.midX + CGFloat(x), y: bounds.midY + CGFloat(y), width: 6, height: 6)
                let card = NSBezierPath(roundedRect: rect, xRadius: 1.5, yRadius: 1.5)
                card.lineWidth = 1.2
                card.stroke()
            }
        }
        drawKeyboardOutline()
    }
}
// Only the title/symbol belongs to a button; its container owns the single tab surface.
final class TabContentButton: QuietFocusButton {
    var projectID: String?
    override var isOpaque: Bool { false }
    override func draw(_ dirtyRect: NSRect) { focusRingType = .none; cell?.drawInterior(withFrame: bounds, in: self); drawKeyboardOutline() }
    override var focusRingMaskBounds: NSRect { bounds.insetBy(dx: 1, dy: 1) }
    override func drawFocusRingMask() { NSBezierPath(roundedRect: focusRingMaskBounds, xRadius: 5, yRadius: 5).fill() }
    func refreshPalette(){
        let ink=NativePalette.color(0x33263f,0xefe5f7,in:effectiveAppearance)
        contentTintColor=ink
        if !title.isEmpty{let attributes=attributedTitle.length>0 ? attributedTitle.attributes(at:0,effectiveRange:nil):[:];var next=attributes;next[.foregroundColor]=ink;attributedTitle=NSAttributedString(string:title,attributes:next)}
        needsDisplay=true
    }
    override func viewDidChangeEffectiveAppearance(){super.viewDidChangeEffectiveAppearance();refreshPalette()}
}

// Native titlebar accessories share the system traffic-light row; only tabs live in the root glass.
final class NativeChrome: NSObject {
    let header = NSStackView()
    let actions = NSStackView()
    let leadingAccessory = NSTitlebarAccessoryViewController()
    let tabScroll = NSScrollView()
    let tabs = NSStackView()
    let menuButton = ProjectButton()
    var command: ((Any) -> Void)?
    private var tabButtons: [NSButton] = []
    private var signature = ""
    private var previousActiveTab: String?
    private var hasRenderedTabs = false
    private var documentDirty=false
    private var saveScopeDirty=false
    private var workspaceBusy=true
    private var modalDepth=0

    init(in root: NSView) {
        super.init()
        guard let window=root.window,let contentGuide=window.contentLayoutGuide as? NSLayoutGuide else { preconditionFailure("Attach native chrome to a window first") }
        header.orientation = .horizontal; header.alignment = .centerY; header.spacing = 8
        let icon=NSImageView(image:NSApp.applicationIconImage);icon.imageScaling = .scaleProportionallyDown
        icon.translatesAutoresizingMaskIntoConstraints=false
        NSLayoutConstraint.activate([icon.widthAnchor.constraint(equalToConstant:18),icon.heightAnchor.constraint(equalToConstant:18)])
        let brand=NSTextField(labelWithString:"RM X");brand.font = .systemFont(ofSize:16,weight:.semibold)
        header.addArrangedSubview(icon);header.addArrangedSubview(brand)
        leadingAccessory.layoutAttribute = .leading
        leadingAccessory.view = NSView(frame:NSRect(x:0,y:0,width:90,height:28))
        header.translatesAutoresizingMaskIntoConstraints=false
        leadingAccessory.view.addSubview(header)
        NSLayoutConstraint.activate([
            header.leadingAnchor.constraint(equalTo:leadingAccessory.view.leadingAnchor,constant:8),
            header.trailingAnchor.constraint(equalTo:leadingAccessory.view.trailingAnchor,constant:-8),
            header.centerYAnchor.constraint(equalTo:leadingAccessory.view.centerYAnchor)
        ])
        window.addTitlebarAccessoryViewController(leadingAccessory)
        configure(menuButton,title:"",label:"Все проекты",action:#selector(openAllProjects))
        actions.orientation = .horizontal
        actions.translatesAutoresizingMaskIntoConstraints=false
        actions.addArrangedSubview(menuButton)
        root.addSubview(actions)
        tabScroll.drawsBackground=false;tabScroll.contentView.drawsBackground=false;tabScroll.borderType = .noBorder
        tabScroll.hasHorizontalScroller=false;tabScroll.hasVerticalScroller=false
        tabScroll.horizontalScrollElasticity = .allowed;tabScroll.autohidesScrollers=true
        tabScroll.translatesAutoresizingMaskIntoConstraints=false;root.addSubview(tabScroll)
        tabs.orientation = .horizontal;tabs.alignment = .centerY;tabs.spacing=4;tabs.translatesAutoresizingMaskIntoConstraints=false
        tabScroll.documentView=tabs
        NSLayoutConstraint.activate([
            actions.leadingAnchor.constraint(equalTo:root.leadingAnchor,constant:22),
            actions.centerYAnchor.constraint(equalTo:tabs.centerYAnchor,constant:6),
            menuButton.widthAnchor.constraint(equalToConstant:32),menuButton.heightAnchor.constraint(equalToConstant:32),
            tabScroll.leadingAnchor.constraint(equalTo:actions.trailingAnchor,constant:6),tabScroll.trailingAnchor.constraint(equalTo:root.trailingAnchor,constant:-16),tabScroll.topAnchor.constraint(equalTo:contentGuide.topAnchor),tabScroll.heightAnchor.constraint(equalToConstant:42),
            tabs.leadingAnchor.constraint(equalTo:tabScroll.contentView.leadingAnchor),tabs.topAnchor.constraint(equalTo:tabScroll.contentView.topAnchor),tabs.heightAnchor.constraint(equalToConstant:36)
        ])
        setDirty(false)
    }
    private func configure(_ button: NSButton, title: String, label: String, action: Selector) {
        button.title = title; button.toolTip = label; button.setAccessibilityLabel(label)
        button.target = self; button.action = action; button.isBordered = false
        button.font = .systemFont(ofSize: 13, weight: .medium); button.bezelStyle = .rounded
        (button.cell as? NSButtonCell)?.highlightsBy=[]
        button.focusRingType = .none
        button.setContentHuggingPriority(.required, for: .horizontal)
    }
    func setDirty(_ dirty: Bool, canSave: Bool? = nil) {
        documentDirty=dirty;saveScopeDirty=canSave ?? dirty;refreshSaveState()
    }
    var canSave: Bool { saveScopeDirty && !workspaceBusy && modalDepth==0 }
    var primaryFocusTarget: NSView? { menuButton.isEnabled ? menuButton : tabButtons.first(where: { $0.isEnabled }) }
    func diagnosticGeometry(in root:NSView)->[String:Any]{
        func rect(_ view:NSView)->[String:Any]{
            var q=NSRect.zero
            if let source=view.window,let target=root.window {
                let base=view.convert(view.bounds,to:nil)
                q=root.convert(source === target ? base:target.convertFromScreen(source.convertToScreen(base)),from:nil)
            }
            return ["x":q.minX,"y":q.minY,"width":q.width,"height":q.height,"hidden":view.isHiddenOrHasHiddenAncestor,"visibleWidth":view.visibleRect.width,"visibleHeight":view.visibleRect.height]}
        let traffic=[NSWindow.ButtonType.closeButton,.miniaturizeButton,.zoomButton].compactMap{root.window?.standardWindowButton($0)}.map{rect($0)}
        return ["brand":rect(header),"actions":rect(actions),"returnToMenu":rect(menuButton),"saveInTitlebar":false,"tabs":rect(tabScroll),"trafficLights":traffic,"saveEnabled":canSave,"dirty":documentDirty,"busy":workspaceBusy,"modalDepth":modalDepth]
    }
    func beginModal(){modalDepth+=1;refreshSaveState()}
    func endModal(){modalDepth=max(0,modalDepth-1);refreshSaveState()}
    private func refreshSaveState(){
        tabButtons.forEach { $0.isEnabled = !workspaceBusy && modalDepth==0 }
        menuButton.isEnabled = !workspaceBusy && modalDepth==0
    }
    func refreshAppearance(){
        let ink=NativePalette.color(0x33263f,0xefe5f7,in:header.effectiveAppearance)
        for view in header.arrangedSubviews {
            if let label=view as? NSTextField{label.textColor=ink}
            if let button=view as? NSButton{button.contentTintColor=ink;button.attributedTitle=NSAttributedString(string:button.title,attributes:[.foregroundColor:ink,.font:button.font ?? NSFont.systemFont(ofSize:13)])}
        }
        refreshSaveState()
        for row in tabs.arrangedSubviews.compactMap({$0 as? ProjectTabSurface}){row.needsDisplay=true;row.arrangedSubviews.compactMap{$0 as? TabContentButton}.forEach{$0.refreshPalette()}}
    }
    func cancelTabMotion() {
        for row in tabs.arrangedSubviews { row.layer?.removeAnimation(forKey: "rmx.tab-selection") }
    }
    func update(projects: [[String:String]], open: [String], active: String?, busy: Bool) {
        let next = projects.map { ($0["id"] ?? "") + "=" + ($0["name"] ?? "") }.joined(separator: "\n") + "|" + open.joined(separator: ",") + "|" + (active ?? "")
        if next != signature {
            let animateSelection = hasRenderedTabs && active != previousActiveTab
                && !NSWorkspace.shared.accessibilityDisplayShouldReduceMotion
            previousActiveTab = active
            hasRenderedTabs = true
            cancelTabMotion()
            signature = next
            for view in tabs.arrangedSubviews { tabs.removeArrangedSubview(view); view.removeFromSuperview() }
            tabButtons = []
            for id in open {
                guard let name = projects.first(where: { $0["id"] == id })?["name"] else { continue }
                let row = ProjectTabSurface(); row.orientation = .horizontal; row.spacing = 3;row.edgeInsets=NSEdgeInsets(top:3,left:8,bottom:3,right:5);row.selected=id==active
                row.heightAnchor.constraint(equalToConstant:34).isActive=true
                let button = TabContentButton(); button.projectID = id
                configure(button, title: name, label: name, action: #selector(openTab(_:)))
                button.lineBreakMode = .byTruncatingTail;button.contentTintColor = .labelColor
                button.attributedTitle=NSAttributedString(string:name,attributes:[.foregroundColor:NSColor.labelColor,.font:NSFont.systemFont(ofSize:13,weight:id==active ? .semibold:.regular)])
                button.widthAnchor.constraint(lessThanOrEqualToConstant: 250).isActive = true
                let close = TabContentButton(); close.projectID = id
                configure(close, title: "", label: "Закрыть вкладку \(name)", action: #selector(closeTab(_:)))
                for inner in [button,close] { (inner.cell as? NSButtonCell)?.showsStateBy = []; (inner.cell as? NSButtonCell)?.backgroundColor = nil }
                close.widthAnchor.constraint(equalToConstant:22).isActive=true;close.heightAnchor.constraint(equalToConstant:24).isActive=true
                close.setContentCompressionResistancePriority(.required,for:.horizontal)
                close.image = NSImage(systemSymbolName: "xmark", accessibilityDescription: nil)?.withSymbolConfiguration(.init(pointSize: 10, weight: .regular))
                row.addArrangedSubview(button); row.addArrangedSubview(close)
                tabs.addArrangedSubview(row); tabButtons += [button,close]
                if animateSelection && row.selected {
                    row.wantsLayer = true
                    let transition = CABasicAnimation(keyPath: "opacity")
                    transition.fromValue = 0.70
                    transition.toValue = 1.0
                    transition.duration = 0.16
                    transition.timingFunction = CAMediaTimingFunction(name: .easeOut)
                    row.layer?.add(transition, forKey: "rmx.tab-selection")
                }
            }
        }
        workspaceBusy=busy
        refreshAppearance()
    }
    @objc private func openAllProjects() { command?(["action":"all-projects"]) }
    @objc private func openTab(_ sender: TabContentButton) { if let id = sender.projectID { command?(["action":"open-project","id":id]) } }
    @objc private func closeTab(_ sender: TabContentButton) { if let id = sender.projectID { command?(["action":"close-project","id":id]) } }
}
