import AppKit

// A separate app-modal panel never participates in the planner's layout or sizing.
// In particular, opening it must not resize a short main window.
final class FilterFocusView: NSView {
    override var acceptsFirstResponder: Bool { true }
}
final class FilterButton: QuietFocusButton {
    var drawsCheckbox = false
    var primary = false
    override func draw(_ dirtyRect: NSRect) {
        guard drawsCheckbox || primary else { super.draw(dirtyRect); return }
        focusRingType = .none
        let appearance = effectiveAppearance
        let accent = NativePalette.color(0x7551ad,0xad8be9,in:appearance)
        let ink = NativePalette.color(0x33263f,0xefe5f7,in:appearance)
        if primary {
            (isHighlighted ? NativePalette.color(0x644098,0xc0a3f2,in:appearance):accent).setFill()
            NSBezierPath(roundedRect:bounds.insetBy(dx:0.5,dy:0.5),xRadius:6,yRadius:6).fill()
        }
        let textColor = primary ? NativePalette.color(0xffffff,0x241a35,in:appearance):ink
                let font = self.font ?? .systemFont(ofSize:13)
        let paragraph = NSMutableParagraphStyle()
        paragraph.lineBreakMode = drawsCheckbox ? .byWordWrapping:.byTruncatingTail
        paragraph.alignment = primary ? .center:.left
        var textRect = bounds.insetBy(dx:primary ? 10:24,dy:4)
        if drawsCheckbox {
            let box = NSRect(x:1,y:(bounds.height-16)/2,width:16,height:16)
            let path = NSBezierPath(roundedRect:box,xRadius:3,yRadius:3)
            if state == .on {
                accent.setFill();path.fill()
                NativePalette.color(0xffffff,0x241a35,in:appearance).setStroke()
                let check = NSBezierPath()
                let bottom = isFlipped ? box.maxY-4:box.minY+4
                let top = isFlipped ? box.minY+4:box.maxY-4
                check.move(to:NSPoint(x:box.minX+3,y:box.midY))
                check.line(to:NSPoint(x:box.minX+7,y:bottom))
                check.line(to:NSPoint(x:box.maxX-3,y:top))
                check.lineWidth = 1.6;check.lineCapStyle = .round;check.stroke()
            } else {
                NativePalette.color(0x8c769f,0x9c83af,in:appearance).setStroke()
                path.lineWidth = 1;path.stroke()
            }
            textRect = NSRect(x:24,y:0,width:max(0,bounds.width-24),height:bounds.height)
        }
        let attributes:[NSAttributedString.Key:Any] = [.font:font,.foregroundColor:textColor,.paragraphStyle:paragraph]
        let storage = NSTextStorage(string:title,attributes:attributes)
        let manager = NSLayoutManager()
        let container = NSTextContainer(size:NSSize(width:textRect.width,height:40))
        container.lineFragmentPadding = 0
        container.maximumNumberOfLines = drawsCheckbox ? 2:1
        container.lineBreakMode = .byTruncatingTail
        manager.addTextContainer(container)
        storage.addLayoutManager(manager)
        let glyphs = manager.glyphRange(for:container)
        let used = manager.usedRect(for:container)
        let origin = NSPoint(x:textRect.minX,y:(bounds.height-used.height)/2)
        manager.drawGlyphs(forGlyphRange:glyphs,at:origin)
        drawKeyboardOutline()
    }
    // Keep this modal fully keyboard-operable without changing macOS keyboard preferences.
    override var acceptsFirstResponder: Bool { true }
    override var canBecomeKeyView: Bool { isEnabled && !isHiddenOrHasHiddenAncestor }
    override func becomeFirstResponder() -> Bool { scrollToVisible(bounds); return super.becomeFirstResponder() }
}

final class NativeFilterDialog: NSObject, NSWindowDelegate {
    let panel: NSPanel
    let neutral = FilterFocusView()
    private(set) var choices: [String: [NSButton]] = [:]
    private var noneButtons: [String: NSButton] = [:]
    private(set) var allButtons: [String: NSButton] = [:]
    let applyButton = FilterButton(title: "Применить", target: nil, action: nil)
    let cancelButton = FilterButton(title: "Отмена", target: nil, action: nil)
    let resetButton = FilterButton(title: "Сбросить", target: nil, action: nil)
    private var gridWidth: CGFloat = 632
    private var gridColumns = 3
    private var groupBudget: CGFloat = 196
    private var counters: [String: NSTextField] = [:]
    private var unrestricted: [String:Bool] = [:]
    private var result: [String: Any] = ["cancelled": true]

    init(teams: [[String: String]], slots: [[String: String]], selectedTeams: [String], selectedSlots: [String], teamsNone: Bool = false, slotsNone: Bool = false) {
        panel = NSPanel(contentRect: NSRect(x: 0, y: 0, width: 680, height: 480), styleMask: [.titled, .closable], backing: .buffered, defer: false)
        super.init()
        let screen = NSScreen.main?.visibleFrame ?? NSRect(x:0,y:0,width:1000,height:700)
        let width = min(680,screen.width - 32)
        gridWidth = max(120,width - 48)
        gridColumns = max(1,min(3,Int((gridWidth + 16) / 200)))
        groupBudget = max(36,min(196,(screen.height - 220) / 2))

        unrestricted=["teamFilters":selectedTeams.isEmpty && !teamsNone,"slotFilters":selectedSlots.isEmpty && !slotsNone]
        panel.title = "Фильтры задач"; panel.titlebarAppearsTransparent=true; panel.backgroundColor=NSColor(name:nil){appearance in NativePalette.color(0xfbf7fe,0x322740,in:appearance)}; panel.isReleasedWhenClosed = false; panel.delegate = self
        panel.collectionBehavior = [.fullScreenAuxiliary]; panel.hidesOnDeactivate = false; panel.isFloatingPanel = false
        panel.contentView = neutral; neutral.focusRingType = .none
        let stack = NSStackView(); stack.orientation = .vertical; stack.alignment = .leading; stack.spacing = 16
        stack.translatesAutoresizingMaskIntoConstraints = false; neutral.addSubview(stack)
        
        addGroup("teamFilters", title: "Команды", items: teams, selected: selectedTeams, maxHeight: 144, to: stack)
        addGroup("slotFilters", title: "Компетенции", items: slots, selected: selectedSlots, maxHeight: 196, to: stack)
        let footer = NSStackView(); footer.orientation = .horizontal; footer.spacing = 8
        let spacer = NSView(); spacer.setContentHuggingPriority(.defaultLow, for: .horizontal)
        footer.addArrangedSubview(resetButton); footer.addArrangedSubview(spacer); footer.addArrangedSubview(cancelButton); footer.addArrangedSubview(applyButton)
        for button in [resetButton, cancelButton, applyButton] { button.bezelStyle = .rounded; button.target = self }
        resetButton.action = #selector(reset); cancelButton.action = #selector(cancel); applyButton.action = #selector(apply)
        cancelButton.keyEquivalent = "\u{1b}"; applyButton.keyEquivalent = "\r"
        stack.addArrangedSubview(footer)
        NSLayoutConstraint.activate([
            stack.leadingAnchor.constraint(equalTo: neutral.leadingAnchor, constant: 24), stack.trailingAnchor.constraint(equalTo: neutral.trailingAnchor, constant: -24),
            stack.topAnchor.constraint(equalTo: neutral.topAnchor, constant: 20), stack.bottomAnchor.constraint(equalTo: neutral.bottomAnchor, constant: -18),
            footer.widthAnchor.constraint(equalTo: stack.widthAnchor)
        ])
        neutral.layoutSubtreeIfNeeded()
        panel.setContentSize(NSSize(width: width, height: min(screen.height - 64,stack.fittingSize.height + 38)))
        for button in choices.values.flatMap({ $0 }) + Array(allButtons.values) + Array(noneButtons.values) + [resetButton,cancelButton,applyButton] {
            button.contentTintColor = NSColor(name:nil) { NativePalette.color(0x7551ad,0xad8be9,in:$0) }
            button.font = .systemFont(ofSize:13)
        }
        applyButton.primary = true
        applyButton.bezelColor = NSColor(name:nil) { NativePalette.color(0x7551ad,0xad8be9,in:$0) }
        applyButton.contentTintColor = NSColor(name:nil) { NativePalette.color(0xffffff,0x241a35,in:$0) }
        panel.initialFirstResponder = neutral
        // A neutral starting point, with an explicit keyboard path into both groups.
        let keyViews = [allButtons["teamFilters"]!, noneButtons["teamFilters"]!] + (choices["teamFilters"] ?? []) + [allButtons["slotFilters"]!, noneButtons["slotFilters"]!] + (choices["slotFilters"] ?? []) + [resetButton, cancelButton, applyButton]
        neutral.nextKeyView = keyViews.first
        for (index, view) in keyViews.enumerated() { view.nextKeyView = keyViews[(index + 1) % keyViews.count] }
    }

    private func addGroup(_ key: String, title: String, items: [[String: String]], selected: [String], maxHeight: CGFloat, to stack: NSStackView) {
        let columns = gridColumns
        let group = NSStackView(); group.orientation = .vertical; group.alignment = .leading; group.spacing = 8
        let header = NSStackView(); header.orientation = .horizontal; header.spacing = 16
        let label = NSTextField(labelWithString: title); label.font = .systemFont(ofSize: 13, weight: .semibold)
        let all = FilterButton(title: "Выбрать все", target: self, action: #selector(selectAll(_:))); all.isBordered = false; all.identifier = NSUserInterfaceItemIdentifier(key)
        all.isEnabled = !items.isEmpty; all.setAccessibilityLabel("\(title): выбрать все")
        let counter = NSTextField(labelWithString: ""); counter.textColor = NSColor(name:nil) { NativePalette.color(0x735f83,0xc4b1d4,in:$0) }; counters[key] = counter
        let spacer = NSView(); spacer.setContentHuggingPriority(.defaultLow, for: .horizontal)
        allButtons[key] = all; header.addArrangedSubview(label); header.addArrangedSubview(counter)
        let clear = FilterButton(title:"Снять всё",target:self,action:#selector(selectNone(_:)));clear.identifier=NSUserInterfaceItemIdentifier(key);clear.isBordered=false; clear.setAccessibilityLabel("\(title): снять всё"); noneButtons[key]=clear
        header.addArrangedSubview(spacer); header.addArrangedSubview(all);header.addArrangedSubview(clear); group.addArrangedSubview(header)
        header.widthAnchor.constraint(equalTo: group.widthAnchor).isActive = true
        let buttons = items.map { item -> NSButton in
            let name = item["name"] ?? "", value = item["key"] ?? ""
            let button = FilterButton(checkboxWithTitle: name, target: self, action: #selector(changed(_:)))
            button.drawsCheckbox = true; button.identifier = NSUserInterfaceItemIdentifier(value); button.state = unrestricted[key] == true || selected.contains(value) ? .on : .off
            button.toolTip = name; button.setAccessibilityLabel(name); button.lineBreakMode = .byWordWrapping; button.cell?.wraps = true; button.cell?.usesSingleLineMode = false; button.heightAnchor.constraint(greaterThanOrEqualToConstant:36).isActive = true
            button.setContentCompressionResistancePriority(.defaultLow, for: .horizontal)
            return button
        }
        choices[key] = buttons
        updateCounter(key)
        var rows = stride(from: 0, to: buttons.count, by: columns).map { start in
            (0..<columns).map { offset -> NSView in start + offset < buttons.count ? buttons[start + offset] : NSView() }
        }
        if rows.isEmpty { rows = [(0..<columns).map { _ in NSView() }] }
        let grid = NSGridView(views: rows); grid.rowSpacing = 12; grid.columnSpacing = 16
        grid.translatesAutoresizingMaskIntoConstraints = false
        grid.xPlacement = .fill
        grid.yPlacement = .fill
        let cellWidth = (gridWidth - CGFloat(columns - 1) * 16) / CGFloat(columns)
        for button in buttons {
            button.translatesAutoresizingMaskIntoConstraints = false
            button.widthAnchor.constraint(equalToConstant:cellWidth).isActive = true
            button.setContentHuggingPriority(.defaultLow,for:.horizontal)
        }
        for index in 0..<columns { grid.column(at: index).width = (gridWidth - CGFloat(columns - 1) * 16) / CGFloat(columns) }
        let scroll = NSScrollView(); scroll.hasVerticalScroller = true; scroll.hasHorizontalScroller = false
        scroll.drawsBackground = false; scroll.borderType = .noBorder; scroll.documentView = grid
        group.addArrangedSubview(scroll); stack.addArrangedSubview(group)
        let rowsCount = max(1, Int(ceil(Double(buttons.count) / Double(columns))))
        NSLayoutConstraint.activate([
            group.widthAnchor.constraint(equalTo: stack.widthAnchor), scroll.widthAnchor.constraint(equalTo: group.widthAnchor),
            scroll.heightAnchor.constraint(equalToConstant: min(groupBudget, min(maxHeight, CGFloat(rowsCount) * 48))),
            grid.leadingAnchor.constraint(equalTo: scroll.contentView.leadingAnchor), grid.topAnchor.constraint(equalTo: scroll.contentView.topAnchor),
            grid.widthAnchor.constraint(equalToConstant: gridWidth)
        ])
    }

    func run(for parent: NSWindow) -> [String: Any] {
        let previous = parent.firstResponder
        let visible = parent.screen?.visibleFrame ?? NSScreen.main!.visibleFrame
        var frame = panel.frame
        frame.origin.x = max(visible.minX, min(visible.maxX - frame.width, parent.frame.midX - frame.width / 2))
        frame.origin.y = max(visible.minY, min(visible.maxY - frame.height, parent.frame.midY - frame.height / 2))
        panel.setFrame(frame, display: false)
        panel.makeKeyAndOrderFront(nil); panel.makeFirstResponder(neutral)
        NSApp.runModal(for: panel)
        panel.orderOut(nil); parent.makeKeyAndOrderFront(nil)
        parent.makeFirstResponder(previous)
        return result
    }
    private func updateCounter(_ key: String) {
        let buttons = choices[key] ?? []
        counters[key]?.stringValue = unrestricted[key] == true ? "Без ограничений" : "\(buttons.filter { $0.state == .on }.count) из \(buttons.count)"
    }
    @objc func selectAll(_ sender: NSButton) {
        guard let key = sender.identifier?.rawValue else { return }
        unrestricted[key]=false;choices[key]?.forEach { $0.state = .on }; updateCounter(key)
    }
    @objc func selectNone(_ sender:NSButton){
        guard let key=sender.identifier?.rawValue else{return}
        unrestricted[key]=false;choices[key]?.forEach{$0.state = .off};updateCounter(key)
    }
    @objc func changed(_ sender: NSButton) {
        for (key, buttons) in choices where buttons.contains(sender) { unrestricted[key]=false;updateCounter(key) }
    }
    @objc func reset() { for (key, buttons) in choices { unrestricted[key]=true;buttons.forEach { $0.state = .on }; updateCounter(key) } }
    @objc func cancel() { result = ["cancelled": true]; NSApp.stopModal() }
    @objc func apply() {
        result = ["cancelled": false]
        for (key, buttons) in choices { let selected=buttons.filter { $0.state == .on }.compactMap { $0.identifier?.rawValue };result[key] = unrestricted[key] == true ? []:selected;result[key+"None"] = unrestricted[key] != true && selected.isEmpty }
        NSApp.stopModal()
    }
    func windowShouldClose(_ sender: NSWindow) -> Bool { cancel(); return false }
}
