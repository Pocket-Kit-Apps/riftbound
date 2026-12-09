import { describe, expect, it } from 'vitest';
import {
  applyDraw,
  applyHolds,
  applyScore,
  conquerWouldPrompt,
  createGame,
  endTurn,
  isTiedAtTarget,
  judge,
  panelsFor,
  redo,
  rematchInput,
  restartGame,
  scoredThisTurn,
  undo,
} from './engine.ts';
import type { GameState, NewGameInput } from './types.ts';

function input(partial: Partial<NewGameInput> = {}): NewGameInput {
  return {
    mode: 'duel',
    target: 8,
    battlefields: 2,
    bestOf: 1,
    players: [
      { name: 'Alex', legend: 'Ashwing', color: 'azure' },
      { name: 'Blair', legend: 'Mire', color: 'gold' },
    ],
    teamNames: null,
    firstPlayerIndex: 0,
    flip: true,
    now: 1_700_000_000_000,
    ...partial,
  };
}

function duel(): GameState {
  return createGame(input());
}

function names(state: GameState): string[] {
  return state.turnOrder.map((id) => state.players.find((player) => player.id === id)?.name ?? '?');
}

describe('createGame', () => {
  it('fills blank names and uses the duel preset shape', () => {
    const game = createGame(input({ players: [{ name: '  ', legend: '', color: 'azure' }, { name: 'Blair', legend: '', color: 'gold' }] }));
    expect(game.players[0]?.name).toBe('Player 1');
    expect(game.players[1]?.name).toBe('Blair');
    expect(game.target).toBe(8);
    expect(game.battlefields).toBe(2);
    expect(game.flip).toBe(true);
    expect(names(game)).toEqual(['Player 1', 'Blair']);
  });

  it('rotates free-for-all seating so the chosen player goes first', () => {
    const game = createGame(
      input({
        mode: 'skirmish',
        battlefields: 3,
        firstPlayerIndex: 1,
        players: [
          { name: 'Alex', legend: '', color: 'azure' },
          { name: 'Blair', legend: '', color: 'gold' },
          { name: 'Casey', legend: '', color: 'crimson' },
        ],
      }),
    );
    expect(names(game)).toEqual(['Blair', 'Casey', 'Alex']);
  });

  it('alternates 2v2 turns and shares a team score', () => {
    const game = createGame(
      input({
        mode: 'magma',
        target: 11,
        battlefields: 3,
        teamNames: ['Gold', 'Blue'],
        players: [
          { name: 'Alex', legend: 'Ashwing', color: 'gold' },
          { name: 'Avery', legend: 'Mire', color: 'gold' },
          { name: 'Blair', legend: 'Cinder', color: 'azure' },
          { name: 'Blake', legend: 'Moss', color: 'azure' },
        ],
      }),
    );
    expect(names(game)).toEqual(['Alex', 'Blair', 'Avery', 'Blake']);
    expect(game.target).toBe(11);
    const alex = game.players[0]!.id;
    const avery = game.players[1]!.id;
    let next = applyScore(game, alex, 1, 'conquer');
    next = applyScore(next, avery, 1, 'hold');
    expect(next.scores[game.teams[0]!.id]).toBe(2);
    expect(next.scores[game.teams[1]!.id]).toBe(0);
    expect(next.events.map((event) => event.playerId)).toEqual([alex, avery]);
  });
});

describe('scoring', () => {
  it('logs conquer and hold and refuses to drop below zero', () => {
    const game = duel();
    const alex = game.players[0]!.id;
    const conquered = applyScore(game, alex, 1, 'conquer');
    expect(conquered.scores[alex]).toBe(1);
    expect(conquered.events[0]?.reason).toBe('conquer');
    const held = applyScore(conquered, alex, 1, 'hold');
    expect(held.scores[alex]).toBe(2);
    const down = applyScore(game, alex, -1, 'adjust');
    expect(down).toBe(game);
    expect(down.events).toHaveLength(0);
  });

  it('wins immediately when one player is alone at the victory score', () => {
    let game = duel();
    const alex = game.players[0]!.id;
    for (let i = 0; i < 8; i += 1) game = applyScore(game, alex, 1, 'hold');
    expect(game.status).toBe('won');
    expect(game.winnerId).toBe(alex);
    expect(game.scores[alex]).toBe(8);
  });

  it('does not let a hold past the winning point stack extra points', () => {
    let game = duel();
    const alex = game.players[0]!.id;
    for (let i = 0; i < 7; i += 1) game = applyScore(game, alex, 1, 'conquer');
    game = applyHolds(game, alex, 3);
    expect(game.scores[alex]).toBe(8);
    expect(game.status).toBe('won');
    expect(game.events.filter((event) => event.reason === 'hold')).toHaveLength(1);
  });

  it('asks before a conquer that could be the final point, and a draw scores the battlefield without a point', () => {
    let game = duel();
    const alex = game.players[0]!.id;
    for (let i = 0; i < 7; i += 1) game = applyScore(game, alex, 1, 'hold');
    expect(conquerWouldPrompt(game, alex)).toBe(true);
    const drawn = applyDraw(game, alex);
    expect(drawn.scores[alex]).toBe(7);
    expect(drawn.status).toBe('playing');
    expect(scoredThisTurn(drawn, alex)).toBe(8);
    expect(drawn.events.at(-1)?.reason).toBe('draw');
    const taken = applyScore(game, alex, 1, 'conquer');
    expect(taken.status).toBe('won');
    expect(taken.scores[alex]).toBe(8);
  });

  it('lets a spell or burn-out point win without the conquer restriction', () => {
    let game = duel();
    const alex = game.players[0]!.id;
    for (let i = 0; i < 7; i += 1) game = applyScore(game, alex, 1, 'hold');
    game = applyScore(game, alex, 1, 'other');
    expect(game.status).toBe('won');
    expect(game.events.at(-1)?.reason).toBe('other');
  });

  it('keeps going when both sides are tied on the victory score', () => {
    const game = duel();
    const alex = game.players[0]!.id;
    const blair = game.players[1]!.id;
    const tied: GameState = { ...game, scores: { [alex]: 8, [blair]: 8 } };
    expect(judge(tied)).toBeNull();
    expect(isTiedAtTarget(tied)).toBe(true);
    expect(conquerWouldPrompt(tied, alex)).toBe(true);
    const broken = applyScore(tied, alex, 1, 'hold');
    expect(broken.scores[alex]).toBe(9);
    expect(broken.status).toBe('won');
    expect(broken.winnerId).toBe(alex);
  });
});

describe('turns and history', () => {
  it('advances the turn and can undo the pass', () => {
    const game = duel();
    const next = endTurn(game);
    expect(next.turn).toBe(2);
    expect(names(next)[next.activeIndex]).toBe('Blair');
    expect(next.events[0]?.reason).toBe('pass');
    const back = undo(next);
    expect(back.turn).toBe(1);
    expect(back.events).toHaveLength(0);
    const forward = redo(back);
    expect(forward.turn).toBe(2);
  });

  it('undoes a winning point back to a live game', () => {
    let game = duel();
    const alex = game.players[0]!.id;
    for (let i = 0; i < 8; i += 1) game = applyScore(game, alex, 1, 'conquer');
    expect(game.status).toBe('won');
    const back = undo(game);
    expect(back.status).toBe('playing');
    expect(back.scores[alex]).toBe(7);
    expect(redo(back).status).toBe('won');
  });

  it('restart clears the table and undo brings the game back', () => {
    const started = duel();
    const alex = started.players[0]!.id;
    const scored = applyScore(started, alex, 1, 'hold');
    const restarted = restartGame(scored);
    expect(restarted.scores[alex]).toBe(0);
    expect(restarted.events).toHaveLength(0);
    expect(restarted.turn).toBe(1);
    expect(undo(restarted).scores[alex]).toBe(1);
  });

  it('puts the across-the-table player on top when the duel is flipped', () => {
    const game = duel();
    const panels = panelsFor(game);
    expect(panels.map((panel) => panel.title)).toEqual(['Blair', 'Alex']);
    expect(panels[0]?.flipped).toBe(true);
    expect(panels[1]?.flipped).toBe(false);
    expect(panelsFor({ ...game, flip: false }).every((panel) => !panel.flipped)).toBe(true);
  });

  it('gives the next seat the first turn on a rematch', () => {
    const game = duel();
    const again = rematchInput(game);
    expect(again.firstPlayerIndex).toBe(1);
    expect(again.players.map((player) => player.name)).toEqual(['Alex', 'Blair']);
    expect(again.seriesId).toBe(game.seriesId);
  });
});
