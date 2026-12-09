export type ViewName = 'setup' | 'board' | 'win' | 'log' | 'history' | 'stats' | 'settings' | 'rules';

export type ConfirmIntent = 'abandon' | 'reset' | 'restart' | 'import' | 'replace';

export type Modal =
  | null
  | { type: 'final'; playerId: string }
  | { type: 'holds'; playerId: string }
  | { type: 'adjust'; playerId: string }
  | { type: 'menu' }
  | {
      type: 'confirm';
      title: string;
      body: string;
      confirm: string;
      danger: boolean;
      intent: ConfirmIntent;
    };

export type WakeState = 'unknown' | 'on' | 'off' | 'unsupported' | 'denied';
