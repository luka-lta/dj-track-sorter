// main/main.js
const { app, BrowserWindow } = require('electron');
const path = require('path');
const { Sidecar } = require('./sidecar');
const { registerIpcHandlers } = require('./ipc-handlers');
const { FolderWatcher } = require('./folder-watcher');
const { setupUpdater } = require('./updater');

let mainWindow;
let sidecar;

/** Das Fenster kann bereits geschlossen sein, wenn Hintergrundprozesse sich melden. */
function sendToRenderer(channel, payload) {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  mainWindow.webContents.send(channel, payload);
}

const folderWatcher = new FolderWatcher(() => sendToRenderer('dj:folder-changed'));

function sidecarCommand() {
  if (app.isPackaged) {
    const ext = process.platform === 'win32' ? '.exe' : '';
    return { command: path.join(process.resourcesPath, 'sidecar', `dj-sorter-sidecar${ext}`), args: [] };
  }
  // Die Test-App (npm run demo) startet hierüber ein Backend mit eigener Datenbank.
  const script = process.env.DJ_SIDECAR_SCRIPT ?? path.join(__dirname, '..', 'backend', 'main.py');
  return { command: process.env.DJ_SIDECAR_PYTHON ?? 'python3', args: [script] };
}

/** Entspricht --background in src/index.css. */
const WINDOW_BACKGROUND = '#141413';

/** Höhe der Fensterknöpfe unter Windows, entspricht der Kopfzeile der Oberfläche. */
const TITLE_BAR_HEIGHT = 44;

function titleBarOptions() {
  if (process.platform === 'darwin') {
    return { titleBarStyle: 'hiddenInset', trafficLightPosition: { x: 18, y: 18 } };
  }
  return {
    titleBarStyle: 'hidden',
    titleBarOverlay: { color: WINDOW_BACKGROUND, symbolColor: '#ecebe8', height: TITLE_BAR_HEIGHT },
    autoHideMenuBar: true,
  };
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1200,
    height: 800,
    minWidth: 1000,
    minHeight: 600,
    show: false,
    backgroundColor: WINDOW_BACKGROUND,
    ...titleBarOptions(),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });
  // Erst zeigen, wenn die Oberfläche steht, damit kein leeres Fenster aufblitzt.
  mainWindow.once('ready-to-show', () => mainWindow.show());
  mainWindow.loadFile(path.join(__dirname, '..', 'renderer-dist', 'index.html'));
}

function startSidecar() {
  const settingsPath = path.join(app.getPath('userData'), 'settings.json');
  // Dieselbe Sidecar-Instanz wiederverwenden, falls vorhanden, damit die in
  // registerIpcHandlers() erzeugten Closures weiterhin auf das richtige
  // Objekt zeigen, wenn der Prozess nach einem Neustart neu gestartet wird.
  if (!sidecar) {
    const { command, args } = sidecarCommand();
    sidecar = new Sidecar(command, args);
    sidecar.on('progress', (progress) => sendToRenderer('dj:progress', progress));
    sidecar.on('crash', (code) => sendToRenderer('dj:sidecar-crash', code));
  }
  sidecar.start(settingsPath);
}

app.whenReady().then(() => {
  startSidecar();
  registerIpcHandlers(sidecar, folderWatcher);
  createWindow();
  setupUpdater(sendToRenderer);

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      if (!sidecar || !sidecar.process) startSidecar();
      createWindow();
    }
  });
});

app.on('window-all-closed', () => {
  if (sidecar) sidecar.stop();
  if (process.platform !== 'darwin') app.quit();
});
