// main/folder-watcher.js
const fs = require('fs');

/** Wartezeit nach der letzten Änderung, damit laufende Downloads und Kopien fertig werden (2 Sekunden). */
const DEBOUNCE_MS = 2 * 1000;

/** Meldet Änderungen in genau einem Ordner. */
class FolderWatcher {
  /** @param {() => void} onChange */
  constructor(onChange) {
    this.onChange = onChange;
    this.watcher = null;
    this.timeoutId = null;
  }

  /** @param {string} directory */
  watch(directory) {
    this.stop();
    try {
      this.watcher = fs.watch(directory, () => this._schedule());
      this.watcher.on('error', (err) => {
        console.error('[folder-watcher]', err.message);
        this.stop();
      });
    } catch (err) {
      // Ein fehlender Ordner wird bereits in der Oberfläche angezeigt.
      console.error('[folder-watcher]', err.message);
    }
  }

  stop() {
    clearTimeout(this.timeoutId);
    if (this.watcher) this.watcher.close();
    this.watcher = null;
  }

  _schedule() {
    clearTimeout(this.timeoutId);
    this.timeoutId = setTimeout(this.onChange, DEBOUNCE_MS);
  }
}

module.exports = { FolderWatcher };
