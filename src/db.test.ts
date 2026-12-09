import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { exportBackup, importBackup, loadLedger, parseBackup, resetDatabase, saveActiveId, saveGame } from './db.ts';
import { createGame } from './engine.ts';
import { DEFAULT_SETTINGS } from './types.ts';

beforeEach(async () => {
  await resetDatabase();
});

describe('indexedDB ledger', () => {
  it('stores the database under the name riftbound and reloads an in-progress game', async () => {
    const game = createGame({
      mode: 'duel',
      target: 8,
      battlefields: 2,
      bestOf: 1,
      players: [
        { name: 'Alex', legend: '', color: 'azure' },
        { name: 'Blair', legend: '', color: 'gold' },
      ],
      teamNames: null,
      firstPlayerIndex: 0,
      flip: true,
    });
    await saveGame(game);
    await saveActiveId(game.id);
    const loaded = await loadLedger();
    expect(loaded.activeGameId).toBe(game.id);
    expect(loaded.games[0]?.players[0]?.name).toBe('Alex');
    expect(loaded.settings).toEqual(DEFAULT_SETTINGS);
    const names = indexedDB.databases ? await indexedDB.databases() : [];
    if (names.length > 0) expect(names.some((entry) => entry.name === 'riftbound')).toBe(true);
  });

  it('round-trips a backup and rejects a foreign file', async () => {
    const game = createGame({
      mode: 'war',
      target: 8,
      battlefields: 3,
      bestOf: 1,
      players: [
        { name: 'Alex', legend: '', color: 'azure' },
        { name: 'Blair', legend: '', color: 'gold' },
        { name: 'Casey', legend: '', color: 'crimson' },
        { name: 'Drew', legend: '', color: 'violet' },
      ],
      teamNames: null,
      firstPlayerIndex: 2,
      flip: false,
    });
    await saveGame(game);
    await saveActiveId(game.id);
    const backup = await exportBackup(await loadLedger());
    await resetDatabase();
    const imported = await importBackup(backup);
    expect(imported.games).toBe(1);
    const loaded = await loadLedger();
    expect(loaded.games[0]?.mode).toBe('war');
    expect(loaded.activeGameId).toBe(game.id);
    expect(() => parseBackup({ app: 'other', version: 1 })).toThrow(/Rift Ledger/);
    expect(() => parseBackup({ app: 'rift-ledger', version: 2, games: [], series: [] })).toThrow(/newer version/);
  });
});
