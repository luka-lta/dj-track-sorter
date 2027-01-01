// main/preload.js
const { contextBridge, ipcRenderer } = require('electron');

/** Entfernt den technischen Vorspann, den Electron vor Fehlermeldungen aus dem Main-Prozess setzt. */
async function invoke(channel, ...args) {
  try {
    return await ipcRenderer.invoke(channel, ...args);
  } catch (err) {
    throw new Error(err.message.replace(/^Error invoking remote method '[^']+': (Error: )?/, ''));
  }
}

/** Registriert einen Listener und liefert die Funktion zum Abmelden. */
function subscribe(channel, callback) {
  const listener = (_e, payload) => callback(payload);
  ipcRenderer.on(channel, listener);
  return () => ipcRenderer.removeListener(channel, listener);
}

contextBridge.exposeInMainWorld('djApi', {
  getSettings: () => invoke('dj:get-settings'),
  saveSettings: (settings) => invoke('dj:save-settings', settings),
  scan: () => invoke('dj:scan'),
  plan: (params) => invoke('dj:plan', params),
  execute: (params) => invoke('dj:execute', params),
  listFolders: () => invoke('dj:list-folders'),
  scanFolder: (folder) => invoke('dj:scan-folder', folder),
  editTracks: (edits) => invoke('dj:edit-tracks', edits),
  checkLibrary: () => invoke('dj:check-library'),
  listMissingCovers: () => invoke('dj:list-missing-covers'),
  findCover: (track) => invoke('dj:find-cover', track),
  addCovers: (covers) => invoke('dj:add-covers', covers),
  listBackups: () => invoke('dj:list-backups'),
  restoreBackup: (id) => invoke('dj:restore-backup', id),
  showFile: (file) => invoke('dj:show-file', file),
  platform: process.platform,
  getHistory: () => invoke('dj:get-history'),
  getStatus: () => invoke('dj:get-status'),
  openInbox: () => invoke('dj:open-inbox'),
  restartApp: () => invoke('dj:restart-app'),
  undo: () => invoke('dj:undo'),
  getWaveform: (contentId) => invoke('dj:get-waveform', contentId),
  installUpdate: () => invoke('dj:install-update'),
  syncGenres: () => invoke('dj:sync-genres'),
  pickFolder: () => invoke('dj:pick-folder'),
  onSidecarCrash: (callback) => ipcRenderer.on('dj:sidecar-crash', (_e, code) => callback(code)),
  onProgress: (callback) => subscribe('dj:progress', callback),
  onFolderChanged: (callback) => subscribe('dj:folder-changed', callback),
  onUpdateReady: (callback) => subscribe('dj:update-ready', callback),
});
