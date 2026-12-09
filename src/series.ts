import { winnerInfo } from './engine.ts';
import type { GameState, Series, SeriesGame } from './types.ts';

export interface TallyEntry {
  key: string;
  name: string;
  wins: number;
}

export function createSeries(game: GameState): Series {
  return {
    id: game.seriesId,
    mode: game.mode,
    bestOf: game.bestOf,
    targetWins: game.bestOf === 3 ? 2 : 1,
    createdAt: game.createdAt,
    games: [],
    status: 'active',
    winnerName: null,
    winnerNames: [],
  };
}

function recompute(series: Series): Series {
  const counts = new Map<string, { wins: number; name: string; playerNames: string[] }>();
  for (const game of series.games) {
    const prev = counts.get(game.seatKey);
    counts.set(game.seatKey, {
      wins: (prev?.wins ?? 0) + 1,
      name: game.winnerName,
      playerNames: game.playerNames,
    });
  }
  let winnerName: string | null = null;
  let winnerNames: string[] = [];
  for (const value of counts.values()) {
    if (value.wins >= series.targetWins) {
      winnerName = value.name;
      winnerNames = value.playerNames;
    }
  }
  return {
    ...series,
    status: winnerName ? 'complete' : 'active',
    winnerName,
    winnerNames,
  };
}

export function syncSeries(series: Series, game: GameState, now = Date.now()): Series {
  const games: SeriesGame[] = series.games.filter((entry) => entry.gameId !== game.id);
  if (game.status === 'won') {
    const info = winnerInfo(game);
    if (info) {
      games.push({
        gameId: game.id,
        seatKey: info.seatKey,
        winnerName: info.name,
        playerNames: info.playerNames,
        at: now,
      });
    }
  }
  return recompute({ ...series, games });
}

export function seriesTable(series: Series, game: GameState): TallyEntry[] {
  const entries: TallyEntry[] =
    game.teams.length > 0
      ? game.teams.map((team, index) => ({ key: `team:${index}`, name: team.name, wins: 0 }))
      : game.players.map((player, index) => ({ key: `seat:${index}`, name: player.name, wins: 0 }));
  for (const entry of series.games) {
    const row = entries.find((item) => item.key === entry.seatKey);
    if (row) row.wins += 1;
  }
  return entries;
}

export function seriesContinues(series: Series | null): boolean {
  return Boolean(series && series.bestOf === 3 && series.status === 'active');
}
