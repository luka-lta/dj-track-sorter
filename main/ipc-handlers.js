// main/ipc-handlers.js
const { app, ipcMain, dialog, shell } = require('electron');
const { addCovers, findCover } = require('./cover-search');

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
  ipcMain.handle('dj:list-folders', () => sidecar.send('list_folders'));
  ipcMain.handle('dj:scan-folder', (_e, folder) => sidecar.send('scan_folder', { folder }));
  ipcMain.handle('dj:edit-tracks', (_e, edits) => sidecar.send('edit_tracks', {
    edits: edits.map((edit) => ({
      track_path: edit.trackPath,
      title: edit.title,
      artist: edit.artist,
      file_stem: edit.fileStem,
      genre: edit.genre,
    })),
  }, WRITE_TIMEOUT_MS));
  ipcMain.handle('dj:check-library', () => sidecar.send('check_library', {}, WRITE_TIMEOUT_MS));
  ipcMain.handle('dj:list-missing-covers', () => sidecar.send('list_missing_covers', {}, WRITE_TIMEOUT_MS));
  ipcMain.handle('dj:find-cover', (_e, track) => findCover(sidecar, track));
  ipcMain.handle('dj:add-covers', (_e, covers) => addCovers(sidecar, covers, WRITE_TIMEOUT_MS));
  ipcMain.handle('dj:list-backups', () => sidecar.send('list_backups'));
  ipcMain.handle('dj:restore-backup', (_e, id) => sidecar.send('restore_backup', { id }, WRITE_TIMEOUT_MS));
  ipcMain.handle('dj:show-file', (_e, file) => shell.showItemInFolder(file));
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
