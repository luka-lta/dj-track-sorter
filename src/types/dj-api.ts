export interface Settings {
  neu_dir: string;
  dj_root: string;
  dry_run: boolean;
  known_genres: string[];
  /** Genres für die Tasten 1 bis 9. Leer bedeutet: die ersten neun bekannten Genres. */
  genre_hotkeys: string[];
  /** Nach dem Setzen eines Genres per Taste zum nächsten Track springen */
  auto_advance: boolean;
  /** Beim Einsortieren Interpret und Titel bereinigen und die Datei danach benennen */
  clean_names: boolean;
  setup_done: boolean;
}

export interface GenreSuggestion {
  genre: string;
  reason: string;
}

export interface Run {
  date: string;
  /** Neue Tracks einsortiert, vorhandene bearbeitet oder Cover ergänzt */
  kind: "sort" | "edit" | "cover";
  tracks: { track_name: string; genre: string }[];
}

export interface Progress {
  done: number;
  total: number;
}

/** Was die App über jeden Track weiß, egal ob neu oder schon einsortiert */
export interface Track {
  track_name: string;
  track_path: string;
  found_in_rekordbox: boolean;
  detected_genre: string | null;
  content_id: string | null;
  title: string | null;
  artist: string | null;
  album: string | null;
  bpm: number | null;
  key: string | null;
  /** Länge in Sekunden */
  duration: number | null;
  artwork_path: string | null;
  /** In kbit/s, null bei verlustfreien und unlesbaren Dateien */
  bitrate: number | null;
  is_low_quality: boolean;
}

export interface ScanTrack extends Track {
  date_added: string;
  suggestion: GenreSuggestion | null;
  /** Pfade bereits vorhandener Dateien desselben Tracks */
  duplicates: string[];
}

export interface FolderTrack extends Track {
  /** Dateiname ohne Endung */
  file_stem: string;
  suggested_names: { title: string | null; artist: string | null; file_stem: string };
}

export interface Folder {
  path: string;
  name: string;
  track_count: number;
}

/** Eintrag in rekordbox, dessen Datei fehlt */
export interface MissingTrack {
  content_id: string;
  title: string | null;
  artist: string | null;
  track_path: string;
}

export interface LibraryCheck {
  track_count: number;
  duplicates: Track[][];
  misplaced: Track[];
  missing: MissingTrack[];
  not_imported: Track[];
  low_quality: Track[];
}

export interface CoverlessTrack extends Track {
  /** Suchbegriff oder null, wenn für eine Suche der Interpret fehlt */
  query: string | null;
}

export interface CoverMatch {
  cover_id: string;
  title: string;
  artist: string;
  album: string | null;
  /** Auch die Fassung stimmt überein, nicht nur Interpret und Titel */
  is_exact: boolean;
  /** Bild als Data-URL */
  preview: string;
}

export interface CoverResult extends ExecuteResult {
  track_path: string;
}

export interface Backup {
  id: string;
  date: string;
}

export interface TrackEdit {
  trackPath: string;
  title: string;
  artist: string;
  /** Dateiname ohne Endung */
  fileStem: string;
  /** null, wenn das Genre bleibt wie es ist */
  genre: string | null;
}

export interface ScanResult {
  tracks: ScanTrack[];
  neu_dir_missing: boolean;
}

export type PlanSource = "mytag" | "user" | "skip";

export interface PlanItem {
  track_name: string;
  track_path: string;
  genre: string | null;
  source: PlanSource;
  write_mytag: boolean;
  previous_genre: string | null;
  target_path: string | null;
  warnings: string[];
}

export type ExecuteStatus = "moved" | "skipped" | "dry_run" | "failed" | "restored";

export interface ExecuteResult {
  track_name: string;
  status: ExecuteStatus;
  error?: string;
}

export type GenreChoices = Record<string, string>;

export interface PlanParams {
  genreChoices: GenreChoices;
  selectedTracks: string[];
}

export interface DjApi {
  platform: string;
  getHistory(): Promise<{ runs: Run[] }>;
  getStatus(): Promise<{ rekordbox_running: boolean }>;
  openInbox(): Promise<void>;
  restartApp(): Promise<void>;
  onProgress(callback: (progress: Progress) => void): () => void;
  getSettings(): Promise<Settings>;
  saveSettings(settings: Settings): Promise<{ saved: boolean }>;
  scan(): Promise<ScanResult>;
  plan(params: PlanParams): Promise<{ plan: PlanItem[] }>;
  execute(params: PlanParams): Promise<{ results: ExecuteResult[] }>;
  listFolders(): Promise<{ folders: Folder[]; root: Folder }>;
  scanFolder(folder: string): Promise<{ tracks: FolderTrack[] }>;
  editTracks(edits: TrackEdit[]): Promise<{ results: ExecuteResult[] }>;
  checkLibrary(): Promise<LibraryCheck>;
  listMissingCovers(): Promise<{ tracks: CoverlessTrack[] }>;
  /** Schickt Interpret und Titel an Deezer */
  findCover(track: { query: string; title: string | null; artist: string | null }): Promise<CoverMatch | null>;
  addCovers(covers: { trackPath: string; coverId: string }[]): Promise<{ results: CoverResult[] }>;
  listBackups(): Promise<{ backups: Backup[] }>;
  restoreBackup(id: string): Promise<{ restored: boolean }>;
  /** Zeigt die Datei im Finder oder Explorer */
  showFile(path: string): Promise<void>;
  undo(): Promise<{ results: ExecuteResult[] }>;
  /** Höhen von 0 bis 31 oder null, wenn rekordbox den Track nicht analysiert hat */
  getWaveform(contentId: string): Promise<{ waveform: number[] | null }>;
  installUpdate(): Promise<void>;
  syncGenres(): Promise<{ known_genres: string[] }>;
  pickFolder(): Promise<string | null>;
  onSidecarCrash(callback: (code: number) => void): void;
  onFolderChanged(callback: () => void): () => void;
  onUpdateReady(callback: (version: string) => void): () => void;
}

declare global {
  interface Window {
    djApi: DjApi;
  }
}
