import { PRESETS } from './presets.ts';
import { PALETTE, type GameState, type NewGameInput, type Settings, type SetupDraft } from './types.ts';

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function defaultDraft(settings?: Pick<Settings, 'flipDuel'>): SetupDraft {
  return {
    mode: 'duel',
    target: 8,
    battlefields: 2,
    bestOf: 1,
    firstIndex: 0,
    flip: settings?.flipDuel ?? true,
    teamNames: ['Team A', 'Team B'],
    players: PALETTE.slice(0, 4).map((color) => ({ name: '', legend: '', color: color.id })),
  };
}

export function draftFromGame(game: GameState): SetupDraft {
  const draft = defaultDraft();
  draft.mode = game.mode;
  draft.target = game.target;
  draft.battlefields = game.battlefields;
  draft.bestOf = game.bestOf;
  draft.flip = game.flip;
  draft.teamNames = game.teams.length === 2 ? [game.teams[0]!.name, game.teams[1]!.name] : ['Team A', 'Team B'];
  const firstId = game.turnOrder[0];
  draft.firstIndex = Math.max(0, game.players.findIndex((player) => player.id === firstId));
  game.players.forEach((player, index) => {
    if (!draft.players[index]) return;
    draft.players[index] = { name: player.name, legend: player.legend, color: player.color };
  });
  return draft;
}

export function draftToInput(draft: SetupDraft): NewGameInput {
  const preset = PRESETS[draft.mode];
  const count = preset.players;
  return {
    mode: draft.mode,
    target: clamp(Math.round(draft.target) || preset.target, 1, 30),
    battlefields: clamp(Math.round(draft.battlefields) || preset.battlefields, 1, 6),
    bestOf: draft.bestOf === 3 ? 3 : 1,
    players: draft.players.slice(0, count).map((player) => ({
      name: player.name.trim(),
      legend: player.legend.trim(),
      color: player.color,
    })),
    teamNames: draft.mode === 'magma' ? [draft.teamNames[0].trim(), draft.teamNames[1].trim()] : null,
    firstPlayerIndex: clamp(draft.firstIndex, 0, count - 1),
    flip: draft.mode === 'duel' ? draft.flip : false,
  };
}
