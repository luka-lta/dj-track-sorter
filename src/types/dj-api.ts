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
  tracks: { track_name: string; genre: string }[];
}

export interface Progress {
  done: number;
  total: number;
}

export interface ScanTrack {
  track_name: string;
  track_path: string;
  found_in_rekordbox: boolean;
  detected_genre: string | null;
  date_added: string;
  content_id: string | null;
  title: string | null;
  artist: string | null;
  album: string | null;
  bpm: number | null;
  key: string | null;
  /** Länge in Sekunden */
  duration: number | null;
  artwork_path: string | null;
  suggestion: GenreSuggestion | null;
  /** Pfade bereits vorhandener Dateien desselben Tracks */
  duplicates: string[];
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
