import type { ModeId } from './types.ts';

export interface ModePreset {
  id: ModeId;
  name: string;
  official: string;
  rule: string;
  players: number;
  teams: boolean;
  target: number;
  battlefields: number;
  summary: string;
}

export const PRESETS: Record<ModeId, ModePreset> = {
  duel: {
    id: 'duel',
    name: '1v1',
    official: 'Duel',
    rule: '487',
    players: 2,
    teams: false,
    target: 8,
    battlefields: 2,
    summary: 'Two players. Two battlefields. First to 8.',
  },
  skirmish: {
    id: 'skirmish',
    name: '3-player FFA',
    official: 'Skirmish',
    rule: '489',
    players: 3,
    teams: false,
    target: 8,
    battlefields: 3,
    summary: 'Free-for-all. Three battlefields. First to 8.',
  },
  war: {
    id: 'war',
    name: '4-player FFA',
    official: 'War',
    rule: '490',
    players: 4,
    teams: false,
    target: 8,
    battlefields: 3,
    summary: 'Free-for-all. Three battlefields. First to 8.',
  },
  magma: {
    id: 'magma',
    name: '2v2',
    official: 'Magma Chamber',
    rule: '491',
    players: 4,
    teams: true,
    target: 11,
    battlefields: 3,
    summary: 'Shared team score. Three battlefields. First to 11.',
  },
};

export const MODE_ORDER: ModeId[] = ['duel', 'skirmish', 'war', 'magma'];
