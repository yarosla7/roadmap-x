const { contextBridge, ipcRenderer } = require('electron');

const initial = ipcRenderer.sendSync('rmx:initial');
const key = 'rmx.roadmaps.v9';
const cache = new Map([
  [initial.legacyVersion ? `rmx.roadmaps.v${initial.legacyVersion}` : key, initial.raw],
  ['rmx.workspace.v1', initial.workspace],
]);
let legacy = initial.legacySource;
const call = (action, ...args) => ipcRenderer.invoke(`rmx:${action}`, ...args);

contextBridge.exposeInMainWorld('rmxNative', {
  version: initial.version,
  build: initial.build,
  loadError: initial.loadError,
  legacySource: legacy,
  scheme: initial.preferences.scheme,
  barMaterial: initial.preferences.barMaterial,
  appearanceMode: initial.preferences.appearance,
  timelinePreferences: initial.preferences.timeline,
  storage: {
    getItem: name => cache.get(name) ?? null,
    setItem: (name, value) => cache.set(name, value),
  },
  async save(text, expected) {
    await call('save', text, legacy ? null : expected);
    legacy = false;
    cache.set(key, text);
  },
  updateWorkspace: (text, projects, activeId, busy, _layout, persist) =>
    call('workspace', text, projects, activeId, busy, persist),
  showProjects: anchor => ipcRenderer.send('rmx:projects', anchor),
  setDirty: (dirty, canSave) => ipcRenderer.send('rmx:dirty', dirty, canSave),
  setScheme: value => call('preference', 'scheme', value),
  setBarMaterial: value => call('preference', 'barMaterial', value),
  setAppearance: value => call('preference', 'appearance', value),
  setTimelinePreferences: value => call('preference', 'timeline', value),
  checkUpdate: () => call("check-update"),
  installUpdate: version => call("install-update",version),
  ready: () => ipcRenderer.send('rmx:ready'),
  importFile: () => call('import'),
  saveFile: (text, name) => call('export-json', text, name),
  saveBytes: (base64, name) => call('export-xlsx', base64, name),
  confirmCloseProject: name => call('confirm-close-project', name),
});

contextBridge.exposeInMainWorld('rmxShell', {
  onEvent: listener => ipcRenderer.on('rmx:event', (_event, type, detail) => listener(type, detail)),
});
