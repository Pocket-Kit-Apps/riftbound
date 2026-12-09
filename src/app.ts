import {
  abandonGame,
  activePlayer,
  applyDraw,
  applyHolds,
  applyScore,
  conquerWouldPrompt,
  createGame,
  endTurn,
  redo,
  rematchInput,
  restartGame,
  setFlip,
  undo,
  winnerInfo,
} from './engine.ts';
import { exportBackup, importBackup, loadLedger, parseBackup, resetDatabase, saveActiveId, saveDraft, saveGame, saveSeries, saveSettings } from './db.ts';
import { draftFromGame, draftToInput, defaultDraft } from './setup.ts';
import { createSeries, seriesContinues, syncSeries } from './series.ts';
import { renderApp, type ViewModel } from './ui.ts';
import { DEFAULT_SETTINGS, type GameState, type ScoreReason, type Series, type Settings, type SetupDraft } from './types.ts';
import { PRESETS } from './presets.ts';
import { askPersistentStorage, bindWakeResume, buzz, setWakeLock } from './wake.ts';
import type { ConfirmIntent, Modal, ViewName, WakeState } from './view.ts';

const VIEWS: ViewName[] = ['setup', 'board', 'win', 'log', 'history', 'stats', 'settings', 'rules'];

function isView(value: unknown): value is ViewName {
  return typeof value === 'string' && (VIEWS as string[]).includes(value);
}

function isReason(value: string | undefined): value is ScoreReason {
  return value === 'conquer' || value === 'hold' || value === 'adjust' || value === 'other' || value === 'draw';
}

class App {
  view: ViewName = 'setup';
  draft: SetupDraft = defaultDraft();
  game: GameState | null = null;
  series: Series | null = null;
  games: GameState[] = [];
  seriesList: Series[] = [];
  settings: Settings = { ...DEFAULT_SETTINGS };
  modal: Modal = null;
  toast: string | null = null;
  wake: WakeState = 'unknown';
  installReady = false;
  logGameId: string | null = null;
  error: string | null = null;
  activeId: string | null = null;
  private installEvent: BeforeInstallPromptEvent | null = null;
  private pendingBackup: unknown = null;
  private chain: Promise<void> = Promise.resolve();
  private queued: (() => Promise<void>) | null = null;
  private toastTimer = 0;
  private warnedWake = false;
  private pressTimer = 0;
  private pressArmed = false;
  private pressX = 0;
  private pressY = 0;
  private pressPlayer = '';
  private suppressUntil = 0;

  hydrate(ledger: Awaited<ReturnType<typeof loadLedger>>): void {
    this.settings = ledger.settings;
    this.games = ledger.games;
    this.seriesList = ledger.series;
    this.activeId = ledger.activeGameId;
    this.draft = ledger.draft ?? defaultDraft(this.settings);
    this.game = this.games.find((game) => game.id === this.activeId) ?? null;
    this.series = this.seriesList.find((series) => series.id === this.game?.seriesId) ?? null;
    if (this.game?.status === 'won') this.view = 'win';
    else if (this.game?.status === 'playing') this.view = 'board';
    else this.view = 'setup';
  }

  fail(error: unknown): void {
    this.error = error instanceof Error ? error.message : 'IndexedDB is unavailable on this phone.';
  }

  async ready(): Promise<void> {
    await this.refreshWake(true);
  }

  bind(): void {
    const root = document.querySelector('#app');
    if (!root) return;
    root.addEventListener('click', (event) => this.onClick(event));
    root.addEventListener('input', (event) => this.onInput(event));
    root.addEventListener('change', (event) => void this.onChange(event));
    root.addEventListener('pointerdown', (event) => this.onPointerDown(event));
    root.addEventListener('pointermove', (event) => this.onPointerMove(event));
    root.addEventListener('pointerup', () => this.onPointerUp());
    root.addEventListener('pointercancel', () => this.clearPress());
    document.addEventListener('keydown', (event) => this.onKey(event));
    window.addEventListener('popstate', (event) => void this.onPop(event.state));
    window.addEventListener('beforeinstallprompt', (event) => {
      event.preventDefault();
      this.installEvent = event;
      this.installReady = true;
      this.render();
    });
    window.addEventListener('appinstalled', () => {
      this.installReady = false;
      this.installEvent = null;
      this.render();
    });
    bindWakeResume(
      () => this.wantsWake(),
      (state) => {
        this.wake = state;
        if (this.view === 'settings') this.render();
      },
    );
    document.addEventListener('pointerdown', () => {
      if (this.wantsWake() && this.wake !== 'on') void this.refreshWake(false);
    });
  }

  private wantsWake(): boolean {
    return Boolean(this.settings.wakeLock && this.game && this.game.status !== 'abandoned' && (this.view === 'board' || this.view === 'win'));
  }

  private enqueue(task: () => Promise<void>): Promise<void> {
    const run = this.chain.then(task);
    this.chain = run.then(
      () => undefined,
      (error: unknown) => {
        this.setToast(error instanceof Error ? error.message : 'Could not save on this phone.');
        this.render();
      },
    );
    return run;
  }

  private model(): ViewModel {
    return {
      view: this.view,
      draft: this.draft,
      game: this.game,
      series: this.series,
      games: this.games,
      seriesList: this.seriesList,
      settings: this.settings,
      modal: this.modal,
      toast: this.toast,
      wake: this.wake,
      installReady: this.installReady,
      logGameId: this.logGameId,
      error: this.error,
    };
  }

  render(): void {
    if (this.view === 'win' && this.game?.status !== 'won') this.view = this.game ? 'board' : 'setup';
    if (this.view === 'board' && this.game?.status === 'won') this.view = 'win';
    const root = document.querySelector('#app');
    if (!root) return;
    const scroller = document.querySelector<HTMLElement>('.screen-body');
    const scrollTop = scroller?.scrollTop ?? 0;
    const active = document.activeElement;
    const field = active instanceof HTMLElement ? active.getAttribute('data-field') : null;
    const selection = active instanceof HTMLInputElement ? ([active.selectionStart, active.selectionEnd] as const) : null;
    root.innerHTML = renderApp(this.model());
    document.title = this.title();
    const nextScroller = document.querySelector<HTMLElement>('.screen-body');
    if (nextScroller) nextScroller.scrollTop = scrollTop;
    if (field) {
      const input = document.querySelector<HTMLInputElement>(`[data-field="${CSS.escape(field)}"]`);
      if (input) {
        input.focus({ preventScroll: true });
        if (selection && selection[0] !== null && selection[1] !== null) {
          input.setSelectionRange(selection[0], selection[1]);
        }
      }
    } else if (this.modal) {
      document.querySelector<HTMLElement>('[data-autofocus]')?.focus({ preventScroll: true });
    }
  }

  private title(): string {
    if (this.view === 'board' && this.game) return `Turn ${this.game.turn} · ${activePlayer(this.game).name}`;
    if (this.view === 'win' && this.game) return `${winnerInfo(this.game)?.name ?? 'Victory'} · Rift Ledger`;
    if (this.view === 'rules') return 'Rules · Rift Ledger';
    if (this.view === 'history') return 'History · Rift Ledger';
    if (this.view === 'stats') return 'Stats · Rift Ledger';
    if (this.view === 'settings') return 'Settings · Rift Ledger';
    if (this.view === 'log') return 'Event log · Rift Ledger';
    return 'Rift Ledger';
  }

  private setToast(message: string | null): void {
    this.toast = message;
    window.clearTimeout(this.toastTimer);
    if (!message) return;
    this.toastTimer = window.setTimeout(() => {
      this.toast = null;
      this.render();
    }, 2800);
  }

  private go(view: ViewName): void {
    if (view === 'log' && !this.logGameId) this.logGameId = this.game?.id ?? null;
    const replace = this.modal !== null;
    this.modal = null;
    this.view = view;
    const state = { view };
    if (replace) history.replaceState(state, '');
    else history.pushState(state, '');
    this.render();
    void this.refreshWake(false);
  }

  private openModal(modal: Exclude<Modal, null>): void {
    const replace = this.modal !== null;
    this.modal = modal;
    const state = { view: this.view, modal: true };
    if (replace) history.replaceState(state, '');
    else history.pushState(state, '');
    this.render();
  }

  private finishModal(task: () => Promise<void>): void {
    this.modal = null;
    this.queued = () => this.enqueue(task);
    history.back();
  }

  private async onPop(state: unknown): Promise<void> {
    this.modal = null;
    const record = typeof state === 'object' && state !== null ? (state as { view?: unknown }) : null;
    const task = this.queued;
    this.queued = null;
    if (record && isView(record.view)) this.view = record.view;
    if (task) await task();
    else this.render();
  }

  private onClick(event: Event): void {
    if (Date.now() < this.suppressUntil) {
      event.preventDefault();
      return;
    }
    const element = event.target instanceof Element ? event.target : null;
    if (element?.classList.contains('sheet-root')) {
      history.back();
      return;
    }
    const target = element?.closest<HTMLElement>('[data-action]') ?? null;
    if (!target || target instanceof HTMLButtonElement && target.disabled) return;
    const action = target.dataset.action;
    if (!action) return;
    if (action === 'nav') {
      const dest = target.dataset.nav;
      if (dest === 'log') this.logGameId = this.game?.id ?? this.logGameId;
      if (isView(dest)) this.go(dest);
      return;
    }
    if (action === 'back') {
      if (this.modal) {
        history.back();
        return;
      }
      history.back();
      return;
    }
    if (action === 'close') {
      history.back();
      return;
    }
    if (action === 'mode') {
      const mode = target.dataset.mode;
      if (mode === 'duel' || mode === 'skirmish' || mode === 'war' || mode === 'magma') this.setMode(mode);
      return;
    }
    if (action === 'color') this.setColor(Number(target.dataset.index), target.dataset.color ?? '');
    else if (action === 'first') this.setFirst(Number(target.dataset.index));
    else if (action === 'step') this.step(target.dataset.step, Number(target.dataset.dir));
    else if (action === 'bestof') this.toggleBestOf();
    else if (action === 'flip-draft') this.toggleDraftFlip();
    else if (action === 'start') void this.enqueue(() => this.startFromDraft(false));
    else if (action === 'conquer') this.onConquer(target.dataset.player ?? '');
    else if (action === 'hold') this.onScore(target.dataset.player ?? '', 1, 'hold');
    else if (action === 'score') this.onScore(target.dataset.player ?? '', Number(target.dataset.delta), target.dataset.reason);
    else if (action === 'end-turn') void this.enqueue(() => this.passTurn());
    else if (action === 'undo') void this.enqueue(() => this.undoGame());
    else if (action === 'redo') void this.enqueue(() => this.redoGame());
    else if (action === 'menu') this.openModal({ type: 'menu' });
    else if (action === 'adjust-open') this.openModal({ type: 'adjust', playerId: target.dataset.player ?? '' });
    else if (action === 'final-take') this.onFinal(true);
    else if (action === 'final-draw') this.onFinal(false);
    else if (action === 'holds') this.onHolds(Number(target.dataset.n));
    else if (action === 'flip-board') this.finishModal(() => this.flipBoard());
    else if (action === 'ask-abandon') this.ask('abandon');
    else if (action === 'ask-restart') this.ask('restart');
    else if (action === 'ask-reset') this.ask('reset');
    else if (action === 'confirm') this.onConfirm();
    else if (action === 'rematch') void this.enqueue(() => this.rematch());
    else if (action === 'new-game') void this.enqueue(() => this.newGame());
    else if (action === 'open-log') {
      this.logGameId = target.dataset.id ?? this.game?.id ?? null;
      this.go('log');
    } else if (action === 'export') void this.enqueue(() => this.exportFile());
    else if (action === 'pick-import') document.querySelector<HTMLInputElement>('#import-file')?.click();
    else if (action === 'install') void this.install();
    else if (action === 'toggle') void this.enqueue(() => this.onToggle(target.dataset.key ?? ''));
  }

  private onInput(event: Event): void {
    const target = event.target;
    if (!(target instanceof HTMLInputElement)) return;
    const field = target.dataset.field;
    if (!field) return;
    if (field.startsWith('name-') || field.startsWith('legend-')) {
      const index = Number(field.slice(field.indexOf('-') + 1));
      const seat = this.draft.players[index];
      if (!seat) return;
      if (field.startsWith('name-')) {
        seat.name = target.value;
        const label = document.querySelector(`[data-first-label="${index}"]`);
        if (label) label.textContent = target.value.trim() || `Player ${index + 1}`;
      } else seat.legend = target.value;
    } else if (field === 'team-0' || field === 'team-1') {
      const index = field === 'team-0' ? 0 : 1;
      this.draft.teamNames[index] = target.value;
    }
    void saveDraft(this.draft);
  }

  private async onChange(event: Event): Promise<void> {
    const target = event.target;
    if (!(target instanceof HTMLInputElement) || target.type !== 'file') return;
    const file = target.files?.[0];
    target.value = '';
    if (!file) return;
    if (file.size > 5_000_000) {
      this.setToast('That backup is too large.');
      this.render();
      return;
    }
    try {
      const raw: unknown = JSON.parse(await file.text());
      const parsed = parseBackup(raw);
      this.pendingBackup = raw;
      this.openModal({
        type: 'confirm',
        title: 'Replace everything on this phone?',
        body: `This backup has ${parsed.games.length} game${parsed.games.length === 1 ? '' : 's'}${parsed.skipped ? ` (${parsed.skipped} damaged records skipped)` : ''}. Current games, stats, and settings will be overwritten.`,
        confirm: 'Import',
        danger: true,
        intent: 'import',
      });
    } catch (error) {
      this.setToast(error instanceof Error ? error.message : 'Could not read that file.');
      this.render();
    }
  }

  private onPointerDown(event: Event): void {
    if (!(event instanceof MouseEvent)) return;
    const target = event.target instanceof Element ? event.target.closest<HTMLElement>('[data-long]') : null;
    if (!target) return;
    this.pressArmed = false;
    this.pressPlayer = target.dataset.player ?? '';
    this.pressX = event.clientX;
    this.pressY = event.clientY;
    window.clearTimeout(this.pressTimer);
    this.pressTimer = window.setTimeout(() => {
      this.pressArmed = true;
      buzz(this.settings.haptics, 16);
    }, 450);
  }

  private onPointerMove(event: Event): void {
    if (!(event instanceof MouseEvent)) return;
    if (!this.pressTimer) return;
    if (Math.hypot(event.clientX - this.pressX, event.clientY - this.pressY) > 14) this.clearPress();
  }

  private onPointerUp(): void {
    const armed = this.pressArmed;
    const playerId = this.pressPlayer;
    this.clearPress();
    if (!armed || !playerId) return;
    this.suppressUntil = Date.now() + 500;
    this.openModal({ type: 'adjust', playerId });
  }

  private clearPress(): void {
    window.clearTimeout(this.pressTimer);
    this.pressTimer = 0;
    this.pressArmed = false;
  }

  private onKey(event: KeyboardEvent): void {
    if (event.key === 'Escape' && this.modal) {
      history.back();
      return;
    }
    const target = event.target instanceof Element ? event.target.closest<HTMLElement>('[data-long]') : null;
    if (target && (event.key === 'Enter' || event.key === ' ')) {
      event.preventDefault();
      this.openModal({ type: 'adjust', playerId: target.dataset.player ?? '' });
    }
  }

  private setMode(mode: SetupDraft['mode']): void {
    const preset = PRESETS[mode];
    this.draft.mode = mode;
    this.draft.target = preset.target;
    this.draft.battlefields = preset.battlefields;
    if (this.draft.firstIndex >= preset.players) this.draft.firstIndex = 0;
    this.draft.flip = mode === 'duel' ? this.settings.flipDuel : false;
    void saveDraft(this.draft);
    this.render();
  }

  private setColor(index: number, color: string): void {
    const seat = this.draft.players[index];
    if (!seat) return;
    if (color === 'azure' || color === 'gold' || color === 'crimson' || color === 'violet' || color === 'emerald' || color === 'rose') {
      seat.color = color;
    }
    void saveDraft(this.draft);
    this.render();
  }

  private setFirst(index: number): void {
    if (!Number.isInteger(index) || index < 0) return;
    this.draft.firstIndex = index;
    void saveDraft(this.draft);
    this.render();
  }

  private step(which: string | undefined, dir: number): void {
    if (which === 'target') this.draft.target = Math.min(30, Math.max(1, this.draft.target + dir));
    if (which === 'battlefields') this.draft.battlefields = Math.min(6, Math.max(1, this.draft.battlefields + dir));
    void saveDraft(this.draft);
    this.render();
  }

  private toggleBestOf(): void {
    this.draft.bestOf = this.draft.bestOf === 3 ? 1 : 3;
    void saveDraft(this.draft);
    this.render();
  }

  private toggleDraftFlip(): void {
    this.draft.flip = !this.draft.flip;
    this.settings = { ...this.settings, flipDuel: this.draft.flip };
    void saveDraft(this.draft);
    void saveSettings(this.settings);
    this.render();
  }

  private onConquer(playerId: string): void {
    void this.enqueue(async () => {
      if (!this.game || !playerId) return;
      if (conquerWouldPrompt(this.game, playerId)) {
        this.openModal({ type: 'final', playerId });
        return;
      }
      await this.addPoints(playerId, 1, 'conquer');
    });
  }

  private onScore(playerId: string, delta: number, reason: string | undefined): void {
    if (!playerId || !isReason(reason) || reason === 'draw' || !Number.isInteger(delta) || delta === 0) return;
    const task = async () => this.addPoints(playerId, delta, reason);
    if (this.modal?.type === 'adjust') this.finishModal(task);
    else void this.enqueue(task);
  }

  private onFinal(take: boolean): void {
    const modal = this.modal;
    if (modal?.type !== 'final') return;
    const playerId = modal.playerId;
    this.finishModal(async () => {
      if (!this.game) return;
      if (take) await this.addPoints(playerId, 1, 'conquer');
      else {
        this.game = applyDraw(this.game, playerId);
        this.setToast(`${activeName(this.game, playerId)} drew a card instead. No point added.`);
        buzz(this.settings.haptics, 8);
        await this.persistGame();
        this.render();
      }
    });
  }

  private onHolds(count: number): void {
    const modal = this.modal;
    if (modal?.type !== 'holds' || !Number.isInteger(count)) return;
    const playerId = modal.playerId;
    this.finishModal(async () => {
      if (!this.game || count <= 0) {
        this.render();
        return;
      }
      this.game = applyHolds(this.game, playerId, count);
      buzz(this.settings.haptics, 12);
      await this.persistGame();
      this.afterWinCheck();
      this.render();
    });
  }

  private onConfirm(): void {
    if (this.modal?.type !== 'confirm') return;
    const intent = this.modal.intent;
    this.finishModal(() => this.runIntent(intent));
  }

  private ask(intent: ConfirmIntent): void {
    const copy = {
      abandon: ['Abandon this game?', 'It stays in the log, and nobody is marked the winner.', 'Abandon'],
      restart: ['Restart this game?', 'Scores, the turn, and the log clear. Undo can bring them back.', 'Restart'],
      reset: ['Erase the ledger?', 'Every game, stat, and setting on this phone will be deleted.', 'Erase'],
      replace: ['Replace the game in progress?', 'The current game will be abandoned, then the new one starts.', 'Replace'],
      import: ['Import this backup?', 'Current data on this phone will be replaced.', 'Import'],
    }[intent];
    this.openModal({ type: 'confirm', title: copy[0], body: copy[1], confirm: copy[2], danger: intent !== 'restart', intent });
  }

  private async runIntent(intent: ConfirmIntent): Promise<void> {
    if (intent === 'abandon') await this.abandon();
    else if (intent === 'restart') await this.restart();
    else if (intent === 'reset') await this.resetAll();
    else if (intent === 'replace') await this.startFromDraft(true);
    else if (intent === 'import') await this.importFile();
  }

  private async startFromDraft(replace: boolean): Promise<void> {
    if (!replace && this.game?.status === 'playing') {
      this.ask('replace');
      return;
    }
    await this.beginGame(replace && this.game?.status === 'playing');
  }

  private async beginGame(abandonCurrent: boolean): Promise<void> {
    if (abandonCurrent && this.game?.status === 'playing') {
      this.game = abandonGame(this.game);
      this.upsertGame(this.game);
      await saveGame(this.game);
    }
    const game = createGame(draftToInput(this.draft));
    const series = createSeries(game);
    this.game = game;
    this.series = series;
    this.activeId = game.id;
    this.upsertGame(game);
    this.upsertSeries(series);
    this.view = 'board';
    this.modal = null;
    history.replaceState({ view: 'board' }, '');
    await this.persistMeta();
    await saveGame(game);
    await saveSeries(series);
    await this.refreshWake(true);
    this.render();
    if (this.settings.promptHolds) this.openModal({ type: 'holds', playerId: activePlayer(game).id });
  }

  private async addPoints(playerId: string, delta: number, reason: ScoreReason): Promise<void> {
    if (!this.game || this.game.status !== 'playing') return;
    const before = this.game;
    this.game = applyScore(this.game, playerId, delta, reason);
    if (this.game === before) {
      this.setToast('Points stay at zero.');
      this.render();
      return;
    }
    buzz(this.settings.haptics, this.game.status === 'won' ? [18, 36, 22] : 12);
    await this.persistGame();
    this.afterWinCheck();
    this.render();
  }

  private async passTurn(): Promise<void> {
    if (!this.game || this.game.status !== 'playing') return;
    this.game = endTurn(this.game);
    buzz(this.settings.haptics, 10);
    await this.persistGame();
    this.render();
    if (this.settings.promptHolds && this.game.status === 'playing') {
      this.openModal({ type: 'holds', playerId: activePlayer(this.game).id });
    }
  }

  private async undoGame(): Promise<void> {
    if (!this.game || this.game.undo.length === 0) return;
    this.game = undo(this.game);
    if (this.game.status === 'playing' && this.view === 'win') {
      this.view = 'board';
      history.replaceState({ view: 'board' }, '');
    }
    buzz(this.settings.haptics, 8);
    await this.persistGame();
    this.render();
  }

  private async redoGame(): Promise<void> {
    if (!this.game || this.game.redo.length === 0) return;
    this.game = redo(this.game);
    buzz(this.settings.haptics, 8);
    await this.persistGame();
    this.afterWinCheck();
    this.render();
  }

  private async flipBoard(): Promise<void> {
    if (!this.game) return;
    this.game = setFlip(this.game, !this.game.flip);
    this.settings = { ...this.settings, flipDuel: this.game.flip };
    this.draft.flip = this.game.flip;
    await saveGame(this.game);
    await saveSettings(this.settings);
    this.upsertGame(this.game);
    this.render();
  }

  private async restart(): Promise<void> {
    if (!this.game) return;
    this.game = restartGame(this.game);
    this.view = 'board';
    history.replaceState({ view: 'board' }, '');
    await this.persistGame();
    this.render();
  }

  private async abandon(): Promise<void> {
    if (!this.game) return;
    this.game = abandonGame(this.game);
    this.upsertGame(this.game);
    await saveGame(this.game);
    this.game = null;
    this.series = null;
    this.activeId = null;
    await saveActiveId(null);
    this.view = 'setup';
    history.replaceState({ view: 'setup' }, '');
    this.setToast('Game abandoned.');
    await this.refreshWake(false);
    this.render();
  }

  private async rematch(): Promise<void> {
    if (!this.game) return;
    const previous = this.game;
    const continuing = seriesContinues(this.series);
    const spec = rematchInput(previous);
    const next = createGame({ ...spec, seriesId: continuing ? spec.seriesId : undefined });
    const series = continuing && this.series ? this.series : createSeries(next);
    this.game = next;
    this.series = series;
    this.activeId = next.id;
    this.draft = draftFromGame(next);
    this.upsertGame(next);
    this.upsertSeries(series);
    this.view = 'board';
    this.modal = null;
    history.replaceState({ view: 'board' }, '');
    await this.persistMeta();
    await saveGame(next);
    await saveSeries(series);
    await saveDraft(this.draft);
    await this.refreshWake(true);
    this.render();
    if (this.settings.promptHolds) this.openModal({ type: 'holds', playerId: activePlayer(next).id });
  }

  private async newGame(): Promise<void> {
    if (this.game) this.draft = draftFromGame(this.game);
    this.game = null;
    this.series = null;
    this.activeId = null;
    await saveActiveId(null);
    await saveDraft(this.draft);
    this.view = 'setup';
    history.replaceState({ view: 'setup' }, '');
    await this.refreshWake(false);
    this.render();
  }

  private async exportFile(): Promise<void> {
    const backup = await exportBackup({
      settings: this.settings,
      games: this.games,
      series: this.seriesList,
      activeGameId: this.activeId,
      draft: this.draft,
    });
    const blob = new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `rift-ledger-${new Date().toISOString().slice(0, 10)}.json`;
    link.click();
    URL.revokeObjectURL(url);
    this.setToast('Backup saved.');
    this.render();
  }

  private async importFile(): Promise<void> {
    if (!this.pendingBackup) return;
    const result = await importBackup(this.pendingBackup);
    this.pendingBackup = null;
    const ledger = await loadLedger();
    this.hydrate(ledger);
    history.replaceState({ view: this.view }, '');
    this.setToast(`Imported ${result.games} game${result.games === 1 ? '' : 's'}.`);
    this.render();
  }

  private async resetAll(): Promise<void> {
    await resetDatabase();
    this.games = [];
    this.seriesList = [];
    this.game = null;
    this.series = null;
    this.activeId = null;
    this.settings = { ...DEFAULT_SETTINGS };
    this.draft = defaultDraft(this.settings);
    this.view = 'setup';
    history.replaceState({ view: 'setup' }, '');
    this.setToast('Ledger erased.');
    await this.refreshWake(false);
    this.render();
  }

  private async onToggle(key: string): Promise<void> {
    if (key !== 'haptics' && key !== 'promptHolds' && key !== 'flipDuel' && key !== 'wakeLock') return;
    this.settings = { ...this.settings, [key]: !this.settings[key] };
    if (key === 'flipDuel') {
      this.draft.flip = this.settings.flipDuel;
      if (this.game?.mode === 'duel') {
        this.game = setFlip(this.game, this.settings.flipDuel);
        this.upsertGame(this.game);
        await saveGame(this.game);
      }
    }
    await saveSettings(this.settings);
    if (key === 'wakeLock') await this.refreshWake(true);
    this.render();
  }

  private async install(): Promise<void> {
    if (!this.installEvent) return;
    await this.installEvent.prompt();
    this.installEvent = null;
    this.installReady = false;
    this.render();
  }

  private afterWinCheck(): void {
    if (this.game?.status !== 'won') return;
    this.view = 'win';
    this.modal = null;
    this.toast = null;
    window.clearTimeout(this.toastTimer);
    history.replaceState({ view: 'win' }, '');
  }

  private async persistGame(): Promise<void> {
    if (!this.game) return;
    if (this.series) {
      this.series = syncSeries(this.series, this.game);
      this.upsertSeries(this.series);
      await saveSeries(this.series);
    }
    this.upsertGame(this.game);
    await saveGame(this.game);
    await saveActiveId(this.activeId);
  }

  private async persistMeta(): Promise<void> {
    await saveActiveId(this.activeId);
    await saveSettings(this.settings);
    await saveDraft(this.draft);
  }

  private upsertGame(game: GameState): void {
    const index = this.games.findIndex((item) => item.id === game.id);
    if (index === -1) this.games.unshift(game);
    else this.games[index] = game;
  }

  private upsertSeries(series: Series): void {
    const index = this.seriesList.findIndex((item) => item.id === series.id);
    if (index === -1) this.seriesList.unshift(series);
    else this.seriesList[index] = series;
  }

  private async refreshWake(announce: boolean): Promise<void> {
    const state = await setWakeLock(this.wantsWake());
    this.wake = state;
    if (announce && (state === 'unsupported' || state === 'denied') && !this.warnedWake) {
      this.warnedWake = true;
      this.setToast('Screen wake is unavailable. Set a long display timeout so the table does not go dark.');
    }
  }
}

function activeName(game: GameState, playerId: string): string {
  return game.players.find((player) => player.id === playerId)?.name ?? 'Player';
}

export async function startApp(): Promise<void> {
  const root = document.querySelector('#app');
  if (root) {
    root.innerHTML = '<div class="boot" data-screen="boot"><p class="brand-kicker">Rift Ledger</p><h1>Opening the ledger…</h1></div>';
  }
  const app = new App();
  try {
    app.hydrate(await loadLedger());
  } catch (error) {
    app.fail(error);
  }
  history.replaceState({ view: app.view }, '');
  app.bind();
  app.render();
  void askPersistentStorage();
  void app.ready();
}
