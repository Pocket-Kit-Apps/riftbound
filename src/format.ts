import type { EventReason, GameState } from './types.ts';
import { PRESETS } from './presets.ts';

const REASONS: Record<EventReason, string> = {
  conquer: 'Conquer',
  hold: 'Hold',
  adjust: 'Adjust',
  other: 'Spell / burn out',
  draw: 'Draw a card',
  pass: 'End turn',
};

export function reasonLabel(reason: EventReason): string {
  return REASONS[reason];
}

export function formatClock(timestamp: number): string {
  return new Date(timestamp).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
}

export function formatDay(timestamp: number): string {
  return new Date(timestamp).toLocaleDateString([], { month: 'short', day: 'numeric' });
}

export function formatDuration(start: number, end: number): string {
  const minutes = Math.max(0, Math.round((end - start) / 60000));
  if (minutes < 1) return 'under a minute';
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return rest === 0 ? `${hours}h` : `${hours}h ${rest}m`;
}

export function pointsToGo(score: number, target: number): string {
  if (score >= target) return score === target ? 'At the victory score' : `${score - target} past the victory score`;
  const left = target - score;
  return left === 1 ? '1 to go' : `${left} to go`;
}

export function modeTitle(state: Pick<GameState, 'mode' | 'bestOf'>): string {
  const preset = PRESETS[state.mode];
  if (state.bestOf === 3 && state.mode === 'duel') return 'Match';
  return preset.official;
}

export function deltaLabel(delta: number, reason: EventReason): string {
  if (reason === 'draw') return 'Draw';
  if (reason === 'pass') return 'Pass';
  if (delta > 0) return `+${delta}`;
  return `${delta}`;
}
