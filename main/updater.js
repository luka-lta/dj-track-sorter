// main/updater.js
const { app, ipcMain } = require('electron');
const { autoUpdater } = require('electron-updater');

/**
 * Sucht beim Start nach Updates und lädt sie im Hintergrund. Installiert wird erst beim Beenden
 * oder wenn der Nutzer den Neustart bestätigt.
 * @param {(channel: string, payload: unknown) => void} sendToRenderer
 */
function setupUpdater(sendToRenderer) {
  ipcMain.handle('dj:install-update', () => {
    if (app.isPackaged) autoUpdater.quitAndInstall();
  });
  if (!app.isPackaged) return;

  autoUpdater.on('update-downloaded', (info) => sendToRenderer('dj:update-ready', info.version));
  autoUpdater.on('error', (err) => console.error('[updater]', err.message));
  // Fehler (z.B. offline) meldet bereits das error-Event.
  autoUpdater.checkForUpdates().catch(() => {});
}

module.exports = { setupUpdater };
