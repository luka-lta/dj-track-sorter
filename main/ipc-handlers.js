// main/ipc-handlers.js
const { app, ipcMain, dialog, shell } = require('electron');

/** Zeitlimit für Läufe, die viele Dateien verschieben können (10 Minuten). */
const WRITE_TIMEOUT_MS = 10 * 60 * 1000;

function registerIpcHandlers(sidecar, folderWatcher) {
  // Der Renderer lädt die Einstellungen beim Start und nach jedem Speichern neu.
  ipcMain.handle('dj:get-settings', async () => {
    const settings = await sidecar.send('get_settings');
    folderWatcher.watch(settings.neu_dir);
    return settings;
  });
  ipcMain.handle('dj:save-settings', (_e, settings) => sidecar.send('save_settings', { settings }));
  ipcMain.handle('dj:scan', () => sidecar.send('scan'));
  ipcMain.handle('dj:plan', (_e, params) => sidecar.send('plan', {
    genre_choices: params.genreChoices,
    selected_tracks: params.selectedTracks,
  }));
  ipcMain.handle('dj:execute', (_e, params) => sidecar.send('execute', {
    genre_choices: params.genreChoices,
    selected_tracks: params.selectedTracks,
  }, WRITE_TIMEOUT_MS));
  ipcMain.handle('dj:undo', () => sidecar.send('undo', {}, WRITE_TIMEOUT_MS));
  ipcMain.handle('dj:get-history', () => sidecar.send('get_history'));
  ipcMain.handle('dj:get-status', () => sidecar.send('get_status'));
  ipcMain.handle('dj:open-inbox', async () => {
    const { neu_dir: inbox } = await sidecar.send('get_settings');
    await shell.openPath(inbox);
  });
  ipcMain.handle('dj:restart-app', () => {
    app.relaunch();
    app.exit();
  });
  ipcMain.handle('dj:get-waveform', (_e, contentId) => sidecar.send('get_waveform', { content_id: contentId }));
  ipcMain.handle('dj:sync-genres', () => sidecar.send('sync_genres'));
  ipcMain.handle('dj:pick-folder', async () => {
    const result = await dialog.showOpenDialog({ properties: ['openDirectory'] });
    if (result.canceled || result.filePaths.length === 0) return null;
    return result.filePaths[0];
  });
}

module.exports = { registerIpcHandlers };
