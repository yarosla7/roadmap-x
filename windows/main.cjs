const { app, BrowserWindow, Menu, dialog, ipcMain, nativeTheme } = require('electron');
const { mkdirSync } = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { PlanStore, readText, atomicWrite, planLimit } = require('./store.cjs');
const { supportsAcrylic, applyBackdrop } = require('./backdrop.cjs');
const acrylicSupported = supportsAcrylic(process.platform, process.getSystemVersion());
let backdrop;

const page = path.join(__dirname, 'generated', 'index.html');
const pageURL = pathToFileURL(page).href;
const workingDirectory = app.isPackaged
  ? path.join(app.getPath('appData'), 'RM X')
  : process.env.RMX_PROFILE_DIR || path.join(app.getPath('appData'), 'RM X Electron');
mkdirSync(workingDirectory, { recursive: true, mode: 0o700 });
app.setPath('userData', workingDirectory);
app.setAppUserModelId('local.rmx.planner');

const workspacePath = path.join(workingDirectory, 'workspace-v1.json');
const preferencesPath = path.join(workingDirectory, 'preferences-v1.json');
const validPreferences = {
  scheme: ['vice', 'classic'],
  barMaterial: ['solid', 'glass'],
  appearance: ['system', 'light', 'dark'],
};
let window, planStore, workspaceTimer, pendingWorkspace;
let preferences = { scheme: 'vice', barMaterial: 'solid', appearance: 'system', timeline: { showNow: true, yearAnchors: {} } };
let activeProject = null;
let projects = [], recent = [];
let dirty = false, canSave = false, busy = false, closing = false, allowClose = false;

function send(type, detail) {
  if (window && !window.isDestroyed()) window.webContents.send('rmx:event', type, detail);
}
function command(action) {
  send('rmx-command', action);
}
function appearance() {
  if (!window || window.isDestroyed()) return;
  backdrop = applyBackdrop(window, nativeTheme, acrylicSupported, backdrop);
  send('rmx-appearance', {
    mode: preferences.appearance, dark: nativeTheme.shouldUseDarkColors,
    reduceTransparency: nativeTheme.prefersReducedTransparency === true,
    increaseContrast: nativeTheme.shouldUseHighContrastColors || nativeTheme.inForcedColorsMode,
  });
  send('rmx-windows-backdrop', backdrop.acrylic);
}
function savePreferences(key, value) {
  if (key === 'timeline') {
    if (!value || Array.isArray(value) || typeof value !== 'object') throw new Error('Некорректные настройки шкалы.');
  } else if (!validPreferences[key]?.includes(value)) {
    throw new Error('Некорректная настройка оформления.');
  }
  const next = { ...preferences, [key]: value };
  atomicWrite(preferencesPath, JSON.stringify(next));
  preferences = next;
  if (key === 'appearance') {
    nativeTheme.themeSource = value;
    appearance();
  }
}
function readPreferences() {
  try {
    const saved = JSON.parse(readText(preferencesPath, 100_000));
    for (const [key, choices] of Object.entries(validPreferences)) {
      if (choices.includes(saved?.[key])) preferences[key] = saved[key];
    }
    if (saved?.timeline && typeof saved.timeline === 'object') preferences.timeline = saved.timeline;
  } catch (error) {
    console.warn('Не удалось прочитать оформление RM X:', error.message);
  }
  nativeTheme.themeSource = preferences.appearance;
}
function flushWorkspace() {
  clearTimeout(workspaceTimer);
  if (pendingWorkspace === undefined) return;
  atomicWrite(workspacePath, pendingWorkspace);
  pendingWorkspace = undefined;
}
function stageWorkspace(text) {
  if (pendingWorkspace === text) return;
  clearTimeout(workspaceTimer);
  pendingWorkspace = text;
  workspaceTimer = setTimeout(() => {
    try { flushWorkspace(); } catch (error) { console.warn('Не удалось сохранить вкладки RM X:', error.message); }
  }, 200);
}
function projectsMenu() {
  return [
    { label: 'Новый проект…', accelerator: 'CommandOrControl+N', enabled: !busy, click: () => command('new-roadmap') },
    ...recent.flatMap(id => {
      const project = projects.find(item => item.id === id);
      return project ? [{ label: project.name, enabled: !busy, click: () => command({ action: 'open-project', id }) }] : [];
    }),
    { type: 'separator' },
    { label: 'Все проекты…', enabled: !busy, click: () => command('all-projects') },
  ];
}
function updateMenu() {
  const items = [
    { label: 'Файл', submenu: [
      { label: activeProject ? 'Сохранить проект' : 'Сохранить библиотеку', accelerator: 'CommandOrControl+S', enabled: canSave && !busy, click: () => command('save') },
      { label: 'Импортировать JSON…', accelerator: 'CommandOrControl+O', enabled: !busy, click: () => command('import') },
      { label: 'Создать резервную копию…', accelerator: 'CommandOrControl+E', enabled: !busy, click: () => command('export') },
      { label: 'Скачать Excel…', enabled: Boolean(activeProject) && !busy, click: () => command('export-excel') },
      { type: 'separator' },
      { label: 'Настройки…', accelerator: 'CommandOrControl+,', enabled: !busy, click: () => command('preferences') },
      { label: 'Закрыть RM X', accelerator: 'Alt+F4', click: () => window.close() },
    ] },
    { label: 'Проекты', submenu: projectsMenu() },
    { label: 'Правка', submenu: [
      { role: 'undo', label: 'Отменить' }, { role: 'redo', label: 'Повторить' }, { type: 'separator' },
      { role: 'cut', label: 'Вырезать' }, { role: 'copy', label: 'Копировать' },
      { role: 'paste', label: 'Вставить' }, { role: 'selectAll', label: 'Выбрать всё' },
    ] },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(items));
}
function permitted(event) {
  const sender = event.senderFrame;
  return window && event.sender === window.webContents && sender?.parent === null &&
    sender.url.split('#')[0] === pageURL;
}
function invoke(action, handler) {
  ipcMain.handle(`rmx:${action}`, (event, ...args) => {
    if (!permitted(event)) throw new Error('Недопустимый источник команды RM X.');
    return handler(...args);
  });
}
function listen(action, handler) {
  ipcMain.on(`rmx:${action}`, (event, ...args) => {
    if (permitted(event)) handler(event, ...args);
  });
}
function safeName(name, extension) {
  const fallback = `rm-x.${extension}`;
  if (typeof name !== 'string' || name.length > 200 || !name.toLowerCase().endsWith(`.${extension}`)) return fallback;
  return name.replace(/[<>:"/\\|?*\p{Cc}]/gu, '_');
}
async function saveAs(bytes, name, extension, label) {
  const result = await dialog.showSaveDialog(window, {
    title: `Сохранить ${label}`,
    defaultPath: path.join(app.getPath('documents'), safeName(name, extension)),
    filters: [{ name: label, extensions: [extension] }],
  });
  if (result.canceled || !result.filePath) return { cancelled: true };
  if ([planStore.file, workspacePath, preferencesPath].some(file => path.resolve(result.filePath).toLowerCase() === path.resolve(file).toLowerCase())) {
    throw new Error('Выберите другой путь для экспорта.');
  }
  atomicWrite(result.filePath, bytes);
  return { saved: true };
}

listen('initial', event => {
  let loaded, loadError, workspace;
  try { loaded = planStore.load(); } catch (error) { loadError = error.message; }
  try { workspace = readText(workspacePath, 1_000_000); } catch { workspace = null; }
  event.returnValue = {
    version: app.getVersion(), build: require('../package.json').rmxBuild, preferences, workspace, loadError,
    raw: loaded?.raw, legacySource: loaded?.legacy, legacyVersion: loaded?.version,
  };
});
listen('dirty', (_event, value, allowed) => {
  dirty = value === true;
  if (canSave === (allowed === true)) return;
  canSave = allowed === true;
  updateMenu();
});
listen('ready', appearance);
listen('projects', (_event, anchor) => {
  if (busy) return;
  const coordinate = value => Math.max(0, Math.round(Number.isFinite(value) ? value : 0));
  Menu.buildFromTemplate(projectsMenu()).popup({ window, x: coordinate(anchor?.x), y: coordinate(anchor?.y) });
});
invoke('workspace', (text, nextProjects, active, isBusy, persist) => {
  if (typeof text !== 'string' || Buffer.byteLength(text) > 1_000_000 || !Array.isArray(nextProjects) ||
    !nextProjects.every(item => typeof item?.id === 'string' && typeof item?.name === 'string')) {
    throw new Error('Некорректное состояние вкладок.');
  }
  const view = JSON.parse(text);
  if (view?.version !== 1) throw new Error('Некорректное состояние вкладок.');
  const nextRecent = Array.isArray(view.recentIds) ? view.recentIds : [];
  if (activeProject !== active || busy !== isBusy || JSON.stringify(projects) !== JSON.stringify(nextProjects) || JSON.stringify(recent) !== JSON.stringify(nextRecent)) {
    activeProject = active;
    busy = isBusy;
    projects = nextProjects;
    recent = nextRecent;
    updateMenu();
  }
  if (persist) stageWorkspace(text);
});
invoke('save', (text, expected) => planStore.save(text, expected));
invoke('preference', savePreferences);
invoke('import', async () => {
  const result = await dialog.showOpenDialog(window, {
    title: 'Импорт JSON в RM X', properties: ['openFile'], filters: [{ name: 'Файл RM X', extensions: ['json'] }],
  });
  if (result.canceled) return { cancelled: true };
  const text = readText(result.filePaths[0], planLimit);
  if (text === null) throw new Error('Файл недоступен.');
  return { text };
});
invoke('export-json', (text, name) => {
  if (typeof text !== 'string') throw new Error('Нет данных для экспорта.');
  return saveAs(text, name, 'json', 'резервную копию RM X');
});
invoke('export-xlsx', (base64, name) => {
  if (typeof base64 !== 'string' || base64.length > 100_000_000) throw new Error('Некорректный файл Excel.');
  const bytes = Buffer.from(base64, 'base64');
  if (bytes.length < 4 || bytes.readUInt32LE(0) !== 0x04034b50) throw new Error('Некорректный файл Excel.');
  return saveAs(bytes, name, 'xlsx', 'книгу Excel');
});
invoke('confirm-close-project', async name => {
  const { response } = await dialog.showMessageBox(window, {
    type: 'question', message: 'Закрыть вкладку?', detail: `В проекте «${String(name)}» есть несохранённые изменения.`,
    buttons: ['Сохранить и закрыть', 'Закрыть без сохранения', 'Отмена'], defaultId: 2, cancelId: 2,
  });
  return ['save', 'discard', 'cancel'][response] || 'cancel';
});

async function checkClose(event) {
  if (allowClose) return;
  event.preventDefault();
  if (closing) return;
  closing = true;
  try {
    if (dirty) {
      const { response } = await dialog.showMessageBox(window, {
        type: 'question', message: 'Сохранить изменения перед выходом?',
        buttons: ['Сохранить', 'Выйти без сохранения', 'Отмена'], defaultId: 0, cancelId: 2,
      });
      if (response === 2) return;
      if (response === 0 && !await window.webContents.executeJavaScript('window.rmxSaveForClose()')) return;
    }
    flushWorkspace();
    allowClose = true;
    window.destroy();
  } catch (error) {
    dialog.showErrorBox('Не удалось закрыть RM X', error.message);
  } finally {
    closing = false;
  }
}
function start() {
  planStore = new PlanStore(workingDirectory);
  readPreferences();
  window = new BrowserWindow({
    title: 'RM X', width: 1320, height: 880, minWidth: 1020, minHeight: 420, show: false,
    icon: path.join(__dirname, 'generated', 'RMX.ico'),
    webPreferences: { preload: path.join(__dirname, 'preload.cjs'), contextIsolation: true, sandbox: true, nodeIntegration: false, spellcheck: false },
  });
  window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  window.webContents.on('will-navigate', event => event.preventDefault());
  window.webContents.session.setPermissionRequestHandler((_contents, _permission, callback) => callback(false));
  window.once('ready-to-show', () => { appearance(); window.show(); });
  window.on('focus', appearance);
  window.on('close', checkClose);
  nativeTheme.on('updated', appearance);
  updateMenu();
  window.loadFile(page).catch(error => dialog.showErrorBox('Не удалось открыть RM X', error.message));
}
if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (!window || window.isDestroyed()) return;
    if (window.isMinimized()) window.restore();
    window.focus();
  });
  app.on('window-all-closed', () => app.quit());
  app.whenReady().then(start).catch(error => {
    dialog.showErrorBox('Не удалось открыть RM X', error.message);
    app.quit();
  });
}

const updater = require('./update.cjs');
let updating = false;
invoke('check-update', async () => (await updater.check(app.getVersion(),process.arch))?.version || '');
invoke('install-update', async version => {
  if (updating || dirty || closing || !app.isPackaged || process.platform !== 'win32') return 'blocked';
  updating = true;
  try {
    const next = await updater.check(app.getVersion(),process.arch);
    if (!next || next.version !== version) return 'changed';
    const file = await updater.stage(next);
    if (!window || window.isDestroyed() || dirty || closing || busy) return 'blocked';
    const {response} = await dialog.showMessageBox(window,{
      type:'question', message:'Закрыть RM X и запустить установщик '+next.version+'?',
      buttons:['Отмена','Обновить'], cancelId:0, defaultId:0,
    });
    if (response !== 1) return 'cancelled';
    if (dirty || closing || busy) return 'blocked';
    flushWorkspace();
    window.setEnabled(false);
    try {
      const error = await require('electron').shell.openPath(file);
      if (error) throw Error(error);
      app.quit();
      return 'started';
    } finally { if (!window.isDestroyed()) window.setEnabled(true); }
  } finally { updating = false; }
});
