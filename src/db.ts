import { normalize } from './engine.ts';
import { defaultDraft } from './setup.ts';
import {
  DEFAULT_SETTINGS,
  PALETTE,
  isColorId,
  type GameState,
  type Series,
  type Settings,
  type SetupDraft,
} from './types.ts';

const DB_NAME = 'riftbound';
const DB_VERSION = 1;

export interface BackupFile {
  version: 1;
  app: 'rift-ledger';
  exportedAt: number;
  games: GameState[];
  series: Series[];
  settings: Settings;
  activeGameId: string | null;
  draft: SetupDraft | null;
}

export interface LoadedLedger {
  settings: Settings;
  games: GameState[];
  series: Series[];
  activeGameId: string | null;
  draft: SetupDraft | null;
}

let dbPromise: Promise<IDBDatabase> | null = null;

function openDb(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains('kv')) db.createObjectStore('kv');
      if (!db.objectStoreNames.contains('games')) db.createObjectStore('games');
      if (!db.objectStoreNames.contains('series')) db.createObjectStore('series');
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => {
      dbPromise = null;
      reject(request.error ?? new Error('Could not open the ledger on this phone.'));
    };
  });
  return dbPromise;
}

function requestToPromise<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('The ledger could not be read.'));
  });
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

async function getAll<T>(storeName: 'games' | 'series'): Promise<T[]> {
  const db = await openDb();
  const tx = db.transaction(storeName, 'readonly');
  const result = await requestToPromise(tx.objectStore(storeName).getAll());
  return (result as T[]) ?? [];
}

async function getKv<T>(key: string): Promise<T | undefined> {
  const db = await openDb();
  const tx = db.transaction('kv', 'readonly');
  const result = await requestToPromise(tx.objectStore('kv').get(key));
  return result as T | undefined;
}

export async function loadLedger(): Promise<LoadedLedger> {
  const [settingsRaw, activeGameId, draft, gamesRaw, seriesRaw] = await Promise.all([
    getKv<Settings>('settings'),
    getKv<string | null>('activeGameId'),
    getKv<SetupDraft | null>('draft'),
    getAll<GameState>('games'),
    getAll<Series>('series'),
  ]);
  const games = gamesRaw.filter(isUsableGame).map((game) => normalize(game));
  const series = seriesRaw.filter(isUsableSeries);
  const active = typeof activeGameId === 'string' ? activeGameId : null;
  const activeGame = games.find((game) => game.id === active);
  return {
    settings: mergeSettings(settingsRaw),
    games,
    series,
    activeGameId: activeGame && activeGame.status !== 'abandoned' ? activeGame.id : null,
    draft: isDraft(draft) ? draft : null,
  };
}

export async function saveGame(game: GameState): Promise<void> {
  const db = await openDb();
  const tx = db.transaction('games', 'readwrite');
  tx.objectStore('games').put(game, game.id);
  await transactionDone(tx);
}

export async function saveSeries(series: Series): Promise<void> {
  const db = await openDb();
  const tx = db.transaction('series', 'readwrite');
  tx.objectStore('series').put(series, series.id);
  await transactionDone(tx);
}

export async function saveSettings(settings: Settings): Promise<void> {
  await putKv('settings', settings);
}

export async function saveDraft(draft: SetupDraft): Promise<void> {
  await putKv('draft', draft);
}

export async function saveActiveId(id: string | null): Promise<void> {
  await putKv('activeGameId', id);
}

async function putKv(key: string, value: unknown): Promise<void> {
  const db = await openDb();
  const tx = db.transaction('kv', 'readwrite');
  tx.objectStore('kv').put(value, key);
  await transactionDone(tx);
}

function transactionDone(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('The ledger could not be saved.'));
    tx.onabort = () => reject(tx.error ?? new Error('The ledger save was aborted.'));
  });
}

export async function exportBackup(ledger: LoadedLedger): Promise<BackupFile> {
  return {
    version: 1,
    app: 'rift-ledger',
    exportedAt: Date.now(),
    games: ledger.games,
    series: ledger.series,
    settings: ledger.settings,
    activeGameId: ledger.activeGameId,
    draft: ledger.draft,
  };
}

export async function importBackup(raw: unknown): Promise<{ games: number; skipped: number }> {
  const parsed = parseBackup(raw);
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(['kv', 'games', 'series'], 'readwrite');
    tx.objectStore('kv').clear();
    tx.objectStore('games').clear();
    tx.objectStore('series').clear();
    for (const game of parsed.games) tx.objectStore('games').put(game, game.id);
    for (const series of parsed.series) tx.objectStore('series').put(series, series.id);
    tx.objectStore('kv').put(parsed.settings, 'settings');
    tx.objectStore('kv').put(parsed.activeGameId, 'activeGameId');
    tx.objectStore('kv').put(parsed.draft, 'draft');
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('Import failed.'));
    tx.onabort = () => reject(tx.error ?? new Error('Import was aborted.'));
  });
  return { games: parsed.games.length, skipped: parsed.skipped };
}

export async function resetDatabase(): Promise<void> {
  if (dbPromise) {
    try {
      const db = await dbPromise;
      db.close();
    } catch {
      /* The handle may already be closing. */
    }
  }
  dbPromise = null;
  await new Promise<void>((resolve, reject) => {
    const request = indexedDB.deleteDatabase(DB_NAME);
    request.onsuccess = () => resolve();
    request.onerror = () => reject(request.error ?? new Error('Could not erase the ledger.'));
    request.onblocked = () => resolve();
  });
}

function mergeSettings(value: unknown): Settings {
  if (!isRecord(value)) return { ...DEFAULT_SETTINGS };
  return {
    haptics: typeof value.haptics === 'boolean' ? value.haptics : DEFAULT_SETTINGS.haptics,
    promptHolds: typeof value.promptHolds === 'boolean' ? value.promptHolds : DEFAULT_SETTINGS.promptHolds,
    flipDuel: typeof value.flipDuel === 'boolean' ? value.flipDuel : DEFAULT_SETTINGS.flipDuel,
    wakeLock: typeof value.wakeLock === 'boolean' ? value.wakeLock : DEFAULT_SETTINGS.wakeLock,
  };
}

function isUsableGame(value: unknown): value is GameState {
  if (!isRecord(value)) return false;
  if (typeof value.id !== 'string' || typeof value.mode !== 'string') return false;
  if (!Array.isArray(value.players) || value.players.length < 2) return false;
  if (!isRecord(value.scores)) return false;
  return value.status === 'playing' || value.status === 'won' || value.status === 'abandoned';
}

function isUsableSeries(value: unknown): value is Series {
  if (!isRecord(value)) return false;
  return typeof value.id === 'string' && Array.isArray(value.games) && (value.bestOf === 1 || value.bestOf === 3);
}

function isDraft(value: unknown): value is SetupDraft {
  if (!isRecord(value)) return false;
  return typeof value.mode === 'string' && Array.isArray(value.players) && Array.isArray(value.teamNames);
}

interface ParsedBackup {
  games: GameState[];
  series: Series[];
  settings: Settings;
  activeGameId: string | null;
  draft: SetupDraft | null;
  skipped: number;
}

export function parseBackup(raw: unknown): ParsedBackup {
  if (!isRecord(raw)) throw new Error('That file is not a Rift Ledger backup.');
  if (raw.app !== 'rift-ledger') throw new Error('That file is not a Rift Ledger backup.');
  if (raw.version !== 1) throw new Error('This backup is from a newer version of Rift Ledger.');
  if (!Array.isArray(raw.games) || !Array.isArray(raw.series)) {
    throw new Error('That backup is missing its games.');
  }
  let skipped = 0;
  const games: GameState[] = [];
  for (const entry of raw.games) {
    if (!isUsableGame(entry)) {
      skipped += 1;
      continue;
    }
    games.push(normalize(coerceGame(entry)));
  }
  const series = raw.series.filter(isUsableSeries).map((entry) => coerceSeries(entry));
  const active = typeof raw.activeGameId === 'string' ? raw.activeGameId : null;
  const activeGame = games.find((game) => game.id === active);
  return {
    games,
    series,
    settings: mergeSettings(raw.settings),
    activeGameId: activeGame && activeGame.status !== 'abandoned' ? activeGame.id : null,
    draft: isDraft(raw.draft) ? sanitizeDraft(raw.draft) : null,
    skipped,
  };
}

function coerceGame(game: GameState): GameState {
  return {
    ...game,
    players: game.players.map((player, index) => ({
      ...player,
      color: isColorId(player.color) ? player.color : (PALETTE[index % PALETTE.length]?.id ?? 'azure'),
      legend: typeof player.legend === 'string' ? player.legend : '',
      teamId: player.teamId ?? null,
    })),
    teams: game.teams ?? [],
    events: game.events ?? [],
    undo: game.undo ?? [],
    redo: game.redo ?? [],
    flip: Boolean(game.flip),
    battlefields: game.battlefields || 2,
    target: game.target || 8,
  };
}

function coerceSeries(series: Series): Series {
  return {
    ...series,
    games: series.games ?? [],
    winnerName: series.winnerName ?? null,
    winnerNames: series.winnerNames ?? [],
    status: series.status === 'complete' ? 'complete' : 'active',
    targetWins: series.targetWins || (series.bestOf === 3 ? 2 : 1),
  };
}

function sanitizeDraft(draft: SetupDraft): SetupDraft {
  const base = defaultDraft();
  return {
    ...base,
    ...draft,
    players: draft.players.slice(0, 4).map((player, index) => ({
      name: typeof player.name === 'string' ? player.name : '',
      legend: typeof player.legend === 'string' ? player.legend : '',
      color: isColorId(player.color) ? player.color : (base.players[index]?.color ?? 'azure'),
    })),
    teamNames: [
      typeof draft.teamNames?.[0] === 'string' ? draft.teamNames[0] : 'Team A',
      typeof draft.teamNames?.[1] === 'string' ? draft.teamNames[1] : 'Team B',
    ],
  };
}
