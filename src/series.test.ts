import { describe, expect, it } from 'vitest';
import { applyScore, createGame, undo } from './engine.ts';
import { createSeries, seriesContinues, seriesTable, syncSeries } from './series.ts';
import { computeStats } from './stats.ts';
import type { NewGameInput } from './types.ts';

function duelInput(bestOf: 1 | 3): NewGameInput {
  return {
    mode: 'duel',
    target: 8,
    battlefields: 2,
    bestOf,
    players: [
      { name: 'Alex', legend: 'Ashwing', color: 'azure' },
      { name: 'Blair', legend: 'Mire', color: 'gold' },
    ],
    teamNames: null,
    firstPlayerIndex: 0,
    flip: false,
  };
}

function winAsAlex(bestOf: 1 | 3, seriesId?: string) {
  let game = createGame({ ...duelInput(bestOf), seriesId });
  const alex = game.players[0]!.id;
  for (let i = 0; i < 8; i += 1) game = applyScore(game, alex, 1, 'hold');
  return game;
}

describe('series', () => {
  it('completes a single game immediately and a best of 3 at two wins', () => {
    const first = winAsAlex(3);
    let series = syncSeries(createSeries(first), first);
    expect(series.status).toBe('active');
    expect(seriesContinues(series)).toBe(true);
    expect(seriesTable(series, first).map((row) => row.wins)).toEqual([1, 0]);
    const second = winAsAlex(3, first.seriesId);
    series = syncSeries(series, second);
    expect(series.status).toBe('complete');
    expect(series.winnerName).toBe('Alex');
    expect(series.winnerNames).toEqual(['Alex']);
    expect(seriesContinues(series)).toBe(false);
  });

  it('drops the game win when the winning point is undone', () => {
    const won = winAsAlex(3);
    const series = syncSeries(createSeries(won), won);
    const undone = syncSeries(series, undo(won));
    expect(undone.games).toHaveLength(0);
    expect(undone.status).toBe('active');
  });
});

describe('stats', () => {
  it('counts player wins, legend wins, and best-of-three match wins', () => {
    const first = winAsAlex(3);
    const second = winAsAlex(3, first.seriesId);
    let series = syncSeries(createSeries(first), first);
    series = syncSeries(series, second);
    const stats = computeStats([first, second], [series]);
    expect(stats.games).toBe(2);
    expect(stats.players.find((row) => row.name === 'Alex')).toMatchObject({ wins: 2, played: 2 });
    expect(stats.players.find((row) => row.name === 'Blair')).toMatchObject({ wins: 0, played: 2 });
    expect(stats.legends.find((row) => row.name === 'Ashwing')?.wins).toBe(2);
    expect(stats.matches).toEqual([{ name: 'Alex', wins: 1, played: 0 }]);
  });
});
