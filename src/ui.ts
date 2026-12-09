import { activePlayer, isTiedAtTarget, panelsFor, playerById, scoreOf, scoreSummary, scoredThisTurn, tableNote, winnerInfo } from './engine.ts';
import { formatClock, formatDay, formatDuration, modeTitle, pointsToGo, reasonLabel } from './format.ts';
import { MODE_ORDER, PRESETS } from './presets.ts';
import { seriesTable } from './series.ts';
import { computeStats } from './stats.ts';
import { PALETTE, type GameState, type Series, type Settings, type SetupDraft } from './types.ts';
import type { Modal, ViewName, WakeState } from './view.ts';

export interface ViewModel {
  view: ViewName;
  draft: SetupDraft;
  game: GameState | null;
  series: Series | null;
  games: GameState[];
  seriesList: Series[];
  settings: Settings;
  modal: Modal;
  toast: string | null;
  wake: WakeState;
  installReady: boolean;
  logGameId: string | null;
  error: string | null;
}

function esc(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function crest(size: number): string {
  return `<svg class="crest" width="${size}" height="${size}" viewBox="0 0 64 64" aria-hidden="true"><rect width="64" height="64" rx="14" fill="#10192b"/><path d="M32 8 L54 32 L32 56 L10 32 Z" fill="none" stroke="#e2b657" stroke-width="3"/><path d="M32 18 C36.5 26 36.5 38 32 46 C27.5 38 27.5 26 32 18 Z" fill="#7eb6ff"/><path d="M32 20 V44" stroke="#f6e4ad" stroke-width="1.5"/></svg>`;
}

function seatLabel(name: string, index: number): string {
  return name.trim() || `Player ${index + 1}`;
}

export function renderApp(vm: ViewModel): string {
  if (vm.error) {
    return `<div class="error-screen" data-screen="error"><div>${crest(72)}<h1>The ledger could not open</h1><p>${esc(vm.error)}</p></div></div>`;
  }
  const inert = vm.modal ? 'inert' : '';
  const screen = screenHtml(vm);
  return `<div class="screen" data-screen="${vm.view}" ${inert}>${screen}</div>${modalHtml(vm)}${vm.toast ? `<div class="toast" role="status">${esc(vm.toast)}</div>` : ''}`;
}

function screenHtml(vm: ViewModel): string {
  switch (vm.view) {
    case 'setup':
      return setupScreen(vm);
    case 'board':
      return vm.game ? boardScreen(vm, vm.game) : setupScreen(vm);
    case 'win':
      return vm.game ? winScreen(vm, vm.game) : setupScreen(vm);
    case 'log':
      return logScreen(vm);
    case 'history':
      return historyScreen(vm);
    case 'stats':
      return statsScreen(vm);
    case 'settings':
      return settingsScreen(vm);
    case 'rules':
      return rulesScreen();
  }
}

function pageHead(title: string, kicker: string): string {
  return `<header class="mast"><div class="brand">${crest(36)}<div><p class="brand-kicker">${kicker}</p><h1>${title}</h1></div></div><button type="button" class="btn btn-small" data-action="back">Back</button></header>`;
}

function setupScreen(vm: ViewModel): string {
  const draft = vm.draft;
  const preset = PRESETS[draft.mode];
  const count = preset.players;
  const modes = MODE_ORDER.map((mode) => {
    const item = PRESETS[mode];
    const on = mode === draft.mode;
    return `<button type="button" class="mode-card ${on ? 'is-selected' : ''}" data-action="mode" data-mode="${mode}" aria-pressed="${on}"><span class="mode-name">${esc(item.name)}</span><span class="mode-official">${esc(item.official)}</span><span class="mode-meta">${item.target} pts · ${item.battlefields} battlefields</span></button>`;
  }).join('');
  const players = draft.players.slice(0, count).map((player, index) => {
    const colors = PALETTE.map((color) => {
      const on = player.color === color.id;
      return `<button type="button" class="color-dot c-${color.id} ${on ? 'is-on' : ''}" data-action="color" data-index="${index}" data-color="${color.id}" aria-label="${color.label}" aria-pressed="${on}"></button>`;
    }).join('');
    const teams = draft.mode === 'magma' && index % 2 === 0
      ? `<label class="field"><span class="field-label">${index === 0 ? 'Team A' : 'Team B'}</span><input data-field="team-${index === 0 ? 0 : 1}" maxlength="18" autocapitalize="words" autocomplete="off" value="${esc(draft.teamNames[index === 0 ? 0 : 1])}" /></label>`
      : '';
    return `<article class="player-card">${teams}<div class="player-top"><strong>${draft.mode === 'magma' ? `Seat ${index + 1}` : `Player ${index + 1}`}</strong><div class="colors">${colors}</div></div><label class="field"><span class="field-label">Name</span><input data-field="name-${index}" maxlength="24" autocapitalize="words" autocomplete="off" placeholder="Player ${index + 1}" value="${esc(player.name)}" /></label><label class="field"><span class="field-label">Legend</span><input data-field="legend-${index}" maxlength="32" autocapitalize="words" autocomplete="off" placeholder="Optional" value="${esc(player.legend)}" /></label></article>`;
  }).join('');
  const first = draft.players.slice(0, count).map((player, index) => {
    const on = draft.firstIndex === index;
    return `<button type="button" class="chip ${on ? 'is-on' : ''}" data-action="first" data-index="${index}" aria-pressed="${on}"><span data-first-label="${index}">${esc(seatLabel(player.name, index))}</span></button>`;
  }).join('');
  const resume = resumeBanner(vm);
  const flip = draft.mode === 'duel'
    ? `<button type="button" class="switch" role="switch" aria-checked="${draft.flip}" data-action="flip-draft"><span class="switch-copy"><strong>Flip the far player</strong><small>Player 1 stays on this side. The other score turns 180° for across the table.</small></span><span class="switch-ui" aria-hidden="true"></span></button>`
    : '';
  return `<header class="mast"><div class="brand">${crest(40)}<div><p class="brand-kicker">Table scorer</p><h1>Rift Ledger</h1></div></div><div class="mast-actions"><button type="button" class="btn btn-small" data-action="nav" data-nav="rules">Rules</button><button type="button" class="btn btn-small" data-action="nav" data-nav="history">History</button><button type="button" class="btn btn-small" data-action="nav" data-nav="settings" aria-label="Settings">Settings</button></div></header>${resume}<div class="screen-body"><p class="lede">Conquer, hold, and the final point. Saved on this phone, ready when the signal is gone.</p><h2 class="section-title">Mode</h2><div class="mode-grid">${modes}</div><p class="hint">${esc(preset.summary)}</p><h2 class="section-title">Table</h2>${players}<div class="stepper-grid"><div><h2 class="section-title">Victory score</h2><div class="stepper"><button type="button" class="btn btn-round" data-action="step" data-step="target" data-dir="-1" ${draft.target <= 1 ? 'disabled' : ''} aria-label="Lower victory score">−</button><strong>${draft.target}</strong><button type="button" class="btn btn-round" data-action="step" data-step="target" data-dir="1" ${draft.target >= 30 ? 'disabled' : ''} aria-label="Raise victory score">+</button></div></div><div><h2 class="section-title">Battlefields</h2><div class="stepper"><button type="button" class="btn btn-round" data-action="step" data-step="battlefields" data-dir="-1" ${draft.battlefields <= 1 ? 'disabled' : ''} aria-label="Fewer battlefields">−</button><strong>${draft.battlefields}</strong><button type="button" class="btn btn-round" data-action="step" data-step="battlefields" data-dir="1" ${draft.battlefields >= 6 ? 'disabled' : ''} aria-label="More battlefields">+</button></div></div></div><p class="hint">Battlefields feed the hold prompt and the final-point reminder. Presets follow the mode: 2 in a Duel, 3 otherwise.</p><button type="button" class="switch" role="switch" aria-checked="${draft.bestOf === 3}" data-action="bestof"><span class="switch-copy"><strong>Best of 3</strong><small>Official Match is a 1v1 first to 2 game wins. Each game still uses this point target.</small></span><span class="switch-ui" aria-hidden="true"></span></button>${flip}<h2 class="section-title">Goes first</h2><div class="chips">${first}</div></div><footer class="dock"><button type="button" class="btn btn-gold btn-block" data-action="start">Start game</button>${vm.installReady ? '<button type="button" class="btn btn-ghost btn-block" data-action="install">Install app</button>' : ''}<p class="fine">Unofficial fan tracker. Not affiliated with Riot Games. Nothing is sent off this phone.</p></footer>`;
}

function resumeBanner(vm: ViewModel): string {
  const game = vm.game;
  if (!game || game.status === 'abandoned') return '';
  const label = game.status === 'won'
    ? `${winnerInfo(game)?.name ?? 'Someone'} already won this one.`
    : `Turn ${game.turn} · ${activePlayer(game).name} to play.`;
  const dest = game.status === 'won' ? 'win' : 'board';
  return `<div class="resume"><p>${esc(label)}</p><button type="button" class="btn btn-gold btn-small" data-action="nav" data-nav="${dest}">Resume</button></div>`;
}

function boardScreen(vm: ViewModel, game: GameState): string {
  const active = activePlayer(game);
  const preset = PRESETS[game.mode];
  const note = tableNote(game);
  const tie = isTiedAtTarget(game) ? `<p class="tie">Tied on ${game.target}. The game continues until one side is strictly ahead.</p>` : '';
  const match = matchLine(vm.series, game);
  const panels = panelsFor(game);
  const markup = panels.map((panel) => panelHtml(panel, game));
  const flipped = game.mode === 'duel' && game.flip && markup.length === 2;
  const seam = '<div class="seam"><button type="button" class="btn btn-gold btn-block seam-btn" data-action="end-turn"><span class="seam-far">End turn</span><span class="seam-near">End turn</span></button></div>';
  const body = flipped
    ? `<div class="panels is-flip">${markup[0]}${seam}${markup[1]}</div>`
    : `<div class="panels is-stack count-${panels.length}">${markup.join('')}</div>`;
  const dock = flipped ? '' : `<footer class="dock"><button type="button" class="btn btn-gold btn-block" data-action="end-turn">End turn</button></footer>`;
  return `<header class="topbar"><div class="turn-block"><p class="turn-kicker">Turn ${game.turn}</p><h1 class="turn-name">${esc(active.name)}</h1><p class="turn-sub">${esc(modeTitle(game))} · first to ${game.target} · ${game.battlefields} battlefields · ${esc(preset.name)}</p></div><div class="top-actions"><button type="button" class="btn btn-small" data-action="undo" ${game.undo.length === 0 ? 'disabled' : ''}>Undo</button><button type="button" class="btn btn-small" data-action="redo" ${game.redo.length === 0 ? 'disabled' : ''}>Redo</button><button type="button" class="btn btn-small" data-action="menu" aria-label="Open menu">Menu</button></div></header>${match}${tie}${note ? `<p class="note">${esc(note)}</p>` : ''}${body}${dock}`;
}

function matchLine(series: Series | null, game: GameState): string {
  if (!series || game.bestOf !== 3) return '';
  const tally = seriesTable(series, game).map((row) => `${esc(row.name)} ${row.wins}`).join(' · ');
  return `<p class="match-line">Match · first to 2 · ${tally}</p>`;
}

function panelHtml(panel: ReturnType<typeof panelsFor>[number], game: GameState): string {
  const pct = Math.max(0, Math.min(100, (panel.score / game.target) * 100));
  const members = panel.members.map((member) => {
    const legend = member.legend ? `<span class="legend">${esc(member.legend)}</span>` : '';
    const live = member.active ? '<span class="live">Turn</span>' : '';
    return `<span class="who ${member.active ? 'is-live' : ''}"><span class="dot c-${member.color}"></span><span class="who-name">${esc(member.name)}</span>${legend}${live}</span>`;
  }).join('');
  const kicker = panel.members.length > 1 ? `<p class="team-kicker">${esc(panel.title)} · shared</p>` : '';
  const scored = panel.active ? `<p class="scored">This turn: ${panel.scored} scored · ${game.battlefields} in play</p>` : '';
  return `<article class="panel c-${panel.color} ${panel.active ? 'is-active' : ''} ${panel.flipped ? 'is-flipped' : ''}"><header class="panel-head"><div>${kicker}<div class="who-row">${members}</div></div><button type="button" class="icon-btn" data-action="adjust-open" data-player="${panel.playerId}" aria-label="Adjust ${esc(panel.title)}">Adjust</button></header><div class="score-row"><button type="button" class="score-btn" data-long="adjust" data-player="${panel.playerId}" aria-label="${esc(panel.title)}, ${panel.score} of ${game.target}. Long press to adjust."><span class="score-num">${panel.score}</span><span class="score-of">/ ${game.target}</span></button><div class="nudge"><button type="button" class="btn btn-round" data-action="score" data-player="${panel.playerId}" data-delta="-1" data-reason="adjust" aria-label="Subtract one from ${esc(panel.title)}" ${panel.score <= 0 ? 'disabled' : ''}>−</button><button type="button" class="btn btn-round btn-plus" data-action="score" data-player="${panel.playerId}" data-delta="1" data-reason="adjust" aria-label="Add one to ${esc(panel.title)}">+</button></div></div><div class="meter" aria-hidden="true"><span style="--p:${pct}%"></span></div><p class="to-go">${esc(pointsToGo(panel.score, game.target))}</p>${scored}<div class="quick"><button type="button" class="btn btn-conquer" data-action="conquer" data-player="${panel.playerId}">+1 Conquer</button><button type="button" class="btn btn-hold" data-action="hold" data-player="${panel.playerId}">+1 Hold</button></div></article>`;
}

function winScreen(vm: ViewModel, game: GameState): string {
  const info = winnerInfo(game);
  const name = info?.name ?? 'Victory';
  const legends = info?.legends.join(' · ') ?? '';
  const members = info && info.playerNames.length > 1 ? info.playerNames.join(' · ') : '';
  const sides = scoreSummary(game).map((side) => `${esc(side.name)} ${side.score}`).join(' · ');
  const continues = Boolean(vm.series && vm.series.bestOf === 3 && vm.series.status === 'active');
  const matchWon = Boolean(vm.series && vm.series.bestOf === 3 && vm.series.status === 'complete');
  const kicker = matchWon ? 'Match won' : 'Victory';
  const tally = vm.series && game.bestOf === 3
    ? `<div class="tally">${seriesTable(vm.series, game).map((row) => `<div><b>${row.wins}</b><span>${esc(row.name)}</span></div>`).join('')}</div>`
    : '';
  const primary = continues ? 'Next game' : 'Rematch';
  const confetti = Array.from({ length: 14 }, (_, index) => `<i style="--i:${index}"></i>`).join('');
  const ended = game.events.at(-1)?.t ?? game.updatedAt;
  return `<div class="win"><div class="confetti" aria-hidden="true">${confetti}</div>${crest(76)}<p class="win-kicker">${kicker}</p><h1 class="win-name">${esc(name)}</h1>${members ? `<p class="win-legend">${esc(members)}</p>` : ''}${legends ? `<p class="win-legend">${esc(legends)}</p>` : ''}<p class="scoreline">${sides}</p><p class="hint">${esc(modeTitle(game))} · ${game.target} to win · turn ${game.turn} · ${esc(formatDuration(game.createdAt, ended))}</p>${tally}<div class="win-actions stack"><button type="button" class="btn btn-gold btn-block" data-action="rematch">${primary}</button><p class="fine">Same players. Scores reset. First turn passes to the next seat.</p><button type="button" class="btn btn-ghost btn-block" data-action="new-game">New game</button><button type="button" class="btn btn-quiet" data-action="open-log">Event log</button><button type="button" class="btn btn-quiet" data-action="undo">Undo last point</button></div></div>`;
}

function logScreen(vm: ViewModel): string {
  const game = vm.games.find((item) => item.id === vm.logGameId) ?? vm.game;
  if (!game) return `${pageHead('Event log', 'Empty')}<div class="screen-body"><div class="empty">${crest(64)}<p>No game to show.</p></div></div>`;
  const events = [...game.events].reverse();
  let lastTurn = -1;
  const rows = events.map((event) => {
    const player = playerById(game, event.playerId);
    const heading = event.turn !== lastTurn ? `<h3 class="log-turn">Turn ${event.turn}</h3>` : '';
    lastTurn = event.turn;
    const name = player?.name ?? 'Player';
    const detail = event.reason === 'draw'
      ? `${esc(name)} drew a card instead · still ${event.scoreAfter}`
      : event.reason === 'pass'
        ? `${esc(name)} ended the turn`
        : `${esc(name)} ${event.delta > 0 ? `+${event.delta}` : event.delta} ${esc(reasonLabel(event.reason))} · now ${event.scoreAfter}`;
    return `${heading}<div class="log-item"><p>${detail}</p><p class="row-meta">${esc(formatClock(event.t))}</p></div>`;
  }).join('');
  const tools = game.id === vm.game?.id && game.status !== 'abandoned'
    ? `<div class="top-actions"><button type="button" class="btn btn-small" data-action="undo" ${game.undo.length === 0 ? 'disabled' : ''}>Undo</button><button type="button" class="btn btn-small" data-action="redo" ${game.redo.length === 0 ? 'disabled' : ''}>Redo</button></div>`
    : '';
  return `<header class="mast"><div class="brand"><div><p class="brand-kicker">${esc(modeTitle(game))}</p><h1>Event log</h1></div></div><div class="mast-actions">${tools}<button type="button" class="btn btn-small" data-action="back">Back</button></div></header><div class="screen-body">${rows || '<div class="empty"><p>No points yet. Conquer and hold will land here.</p></div>'}</div>`;
}

function historyScreen(vm: ViewModel): string {
  const games = [...vm.games].sort((a, b) => b.updatedAt - a.updatedAt);
  const rows = games.map((game) => {
    const sides = scoreSummary(game).map((side) => `${esc(side.name)} ${side.score}`).join(' · ');
    const winner = game.status === 'won' ? `${esc(winnerInfo(game)?.name ?? 'Winner')} won` : game.status === 'abandoned' ? 'Abandoned' : 'In progress';
    const ended = game.events.at(-1)?.t ?? game.updatedAt;
    return `<button type="button" class="row" data-action="open-log" data-id="${game.id}"><span class="row-title">${esc(modeTitle(game))} · ${esc(formatDay(game.createdAt))}</span><span class="row-meta">${sides}</span><span class="badge">${winner}</span><span class="row-meta">${esc(formatDuration(game.createdAt, ended))}</span></button>`;
  }).join('');
  return `${pageHead('History', 'On this phone')}<div class="screen-body">${rows || `<div class="empty">${crest(64)}<h2>No finished games yet</h2><p>Play a game and the result stays here, even offline.</p></div>`}</div>`;
}

function statsScreen(vm: ViewModel): string {
  const stats = computeStats(vm.games, vm.seriesList);
  const block = (title: string, rows: { name: string; wins: number; played: number }[], empty: string, suffix: string) => {
    if (rows.length === 0) return `<h2 class="section-title">${title}</h2><p class="hint">${empty}</p>`;
    const max = Math.max(...rows.map((row) => row.wins), 1);
    const body = rows.map((row) => `<article class="stat"><strong>${esc(row.name)}</strong><span class="row-meta">${row.wins} ${suffix}${row.played ? ` · ${row.played} games` : ''}</span><div class="bar" aria-hidden="true"><span style="width:${Math.round((row.wins / max) * 100)}%"></span></div></article>`).join('');
    return `<h2 class="section-title">${title}</h2><div class="stack">${body}</div>`;
  };
  const modes = stats.modes.map((mode) => `${esc(mode.label)} ${mode.count}`).join(' · ');
  return `${pageHead('Stats', 'On this phone')}<div class="screen-body"><p class="lede">${stats.games} decided game${stats.games === 1 ? '' : 's'}${stats.abandoned ? ` · ${stats.abandoned} abandoned` : ''}${modes ? ` · ${modes}` : ''}</p>${block('Wins by player', stats.players, 'Win a game with named players and they will collect here. Team games credit both players.', 'wins')}${block('Wins by legend', stats.legends, 'Add a legend at setup and its wins will collect here.', 'wins')}${block('Best of 3', stats.matches, 'No finished best-of-three yet.', 'match wins')}</div>`;
}

function settingsScreen(vm: ViewModel): string {
  const wakeLabel = {
    unknown: 'Not checked yet.',
    on: 'On. The screen stays awake during a game.',
    off: 'Off.',
    unsupported: 'This browser has no Wake Lock. Lengthen the display timeout instead.',
    denied: 'The browser blocked Wake Lock. Lengthen the display timeout, or try again after a tap.',
  }[vm.wake];
  const toggle = (key: keyof Settings, title: string, detail: string) =>
    `<button type="button" class="switch" role="switch" aria-checked="${vm.settings[key]}" data-action="toggle" data-key="${key}"><span class="switch-copy"><strong>${title}</strong><small>${detail}</small></span><span class="switch-ui" aria-hidden="true"></span></button>`;
  return `${pageHead('Settings', 'This phone')}<div class="screen-body">${toggle('promptHolds', 'Ask for holds', 'At the start of each turn, ask how many battlefields are held.')}${toggle('flipDuel', 'Flip 1v1 by default', 'Turn the far player’s panel around when a Duel starts.')}${toggle('haptics', 'Haptics', 'A short vibration on taps. Some browsers ignore it.')}${toggle('wakeLock', 'Keep the screen awake', wakeLabel)}<h2 class="section-title">Backup</h2><div class="stack"><button type="button" class="btn btn-ghost" data-action="export">Export JSON</button><button type="button" class="btn btn-ghost" data-action="pick-import">Import JSON</button><input id="import-file" class="sr-only" type="file" accept="application/json,.json" /><button type="button" class="btn btn-danger" data-action="ask-reset">Erase everything</button></div>${vm.installReady ? '<button type="button" class="btn btn-gold btn-block" data-action="install">Install app</button>' : '<p class="hint">To install: open the browser menu, then Install app or Add to Home screen. Open it from the icon so it runs on its own. The first visit needs a connection. After that it is stored on the phone.</p>'}<p class="fine">Database name: riftbound. No account, no network, no analytics.</p></div>`;
}

function rulesScreen(): string {
  return `${pageHead('Rules quick ref', 'Scoring only')}<div class="screen-body rules"><p>A short table card for points. It is not the full Riftbound rules, and this tracker is not affiliated with Riot Games.</p><h2>Scoring a battlefield</h2><p>You score a battlefield you have not already scored this turn in one of two ways. Each is worth 1 point, and each battlefield scores at most once per turn for you.</p><ul><li><strong>Conquer.</strong> You take control of it.</li><li><strong>Hold.</strong> You still control it during the scoring step of your Beginning Phase.</li></ul><p>In a team game a battlefield scores at most once per team per turn. A battlefield your teammate controlled during your Beginning Phase cannot be conquered by your team that turn.</p><h2>Winning</h2><p>The Victory Score is 8 in a Duel, a Match, Skirmish, and War. It is 11 in Magma Chamber, and the team shares one score. You win when you have at least that many points and strictly more than every opponent. A tie on the victory score does not end the game. The Core Rules check this at cleanup. This tracker calls it as soon as one side is alone at or past the target.</p><p>Points do not go below 0.</p><h2>The final point</h2><p>If you are one point from the Victory Score, or already on it, a conquer awards the point only when you have scored every battlefield in play this turn. Otherwise you draw a card. You still conquered: the battlefield counts as scored, and only the point is replaced.</p><p>Holds, spells, and a point chosen when an opponent burns out are not under this limit. Any of those can win the game.</p><p>In a Duel there are two battlefields. From 7, holding one wins. Conquering both in the same turn wins: the first conquer draws a card, the second takes the point. Holding one and conquering the other also wins. One conquer, while the other battlefield was not scored this turn, draws a card.</p><h2>Modes</h2><div class="stack"><article class="fact"><strong>Duel</strong><span>2 players · 2 battlefields · 8 points · one game. Second player channels an extra rune.</span></article><article class="fact"><strong>Match</strong><span>A Duel, best of 3. First to 2 game wins. Turn this on with Best of 3.</span></article><article class="fact"><strong>Skirmish</strong><span>3 players · 3 battlefields · 8 points. First player skips a draw. Last player channels an extra rune.</span></article><article class="fact"><strong>War</strong><span>4 players · 3 battlefields · 8 points. Same first-turn reminder as Skirmish.</span></article><article class="fact"><strong>Magma Chamber</strong><span>2v2 · 3 battlefields · 11 shared points. Turns alternate team, opponent, teammate, opponent.</span></article></div><p class="hint">Draws and rune channeling are reminders only. This tracker does not count cards.</p><h2>Where this came from</h2><p>Checked against the Riftbound Core Rules dated 9 October 2026 (Radiance): rules 194, 469–474, and 487–491, as printed in the public rules text. House targets and battlefield counts can be changed at setup.</p></div>`;
}

function modalHtml(vm: ViewModel): string {
  const modal = vm.modal;
  if (!modal) return '';
  if (modal.type === 'menu') return menuSheet(vm);
  if (modal.type === 'confirm') {
    return sheet(modal.title, '', `<p>${esc(modal.body)}</p><div class="stack"><button type="button" class="btn ${modal.danger ? 'btn-danger' : 'btn-gold'} btn-block" data-action="confirm" data-autofocus>${esc(modal.confirm)}</button><button type="button" class="btn btn-quiet" data-action="close">Cancel</button></div>`);
  }
  const game = vm.game;
  if (!game) return '';
  if (modal.type === 'final') return finalSheet(game, modal.playerId);
  if (modal.type === 'holds') return holdsSheet(game, modal.playerId);
  if (modal.type === 'adjust') return adjustSheet(game, modal.playerId);
  return '';
}

function menuSheet(vm: ViewModel): string {
  const playing = vm.game?.status === 'playing';
  return sheet('Menu', '', `<div class="menu-list"><button type="button" class="btn btn-ghost" data-action="nav" data-nav="log">Event log</button><button type="button" class="btn btn-ghost" data-action="nav" data-nav="rules">Rules quick ref</button><button type="button" class="btn btn-ghost" data-action="nav" data-nav="history">History</button><button type="button" class="btn btn-ghost" data-action="nav" data-nav="stats">Stats</button><button type="button" class="btn btn-ghost" data-action="nav" data-nav="settings">Settings</button>${vm.game?.mode === 'duel' ? `<button type="button" class="btn btn-ghost" data-action="flip-board">${vm.game.flip ? 'Unflip the far panel' : 'Flip the far panel'}</button>` : ''}${playing ? '<button type="button" class="btn btn-ghost" data-action="ask-restart">Restart this game</button><button type="button" class="btn btn-danger" data-action="ask-abandon">Abandon game</button>' : ''}<button type="button" class="btn btn-quiet" data-action="close">Close</button></div>`);
}

function finalSheet(game: GameState, playerId: string): string {
  const player = playerById(game, playerId);
  const name = player?.name ?? 'This player';
  const score = scoreOf(game, playerId);
  const before = scoredThisTurn(game, playerId);
  const after = before + 1;
  const complete = after >= game.battlefields;
  const lead = score >= game.target
    ? `${name} is on ${score}, already at the victory score of ${game.target}.`
    : `${name} is on ${score}, one point from ${game.target}.`;
  const team = game.mode === 'magma'
    ? ' In 2v2, a battlefield a teammate already held at the start of this turn does not have to be scored again by you.'
    : '';
  const takeClass = complete ? 'btn btn-gold' : 'btn btn-ghost';
  const drawClass = complete ? 'btn btn-ghost' : 'btn btn-gold';
  return sheet('Final point', esc(name), `<p>${esc(lead)} A conquer awards that point only if every battlefield was scored this turn. Otherwise draw a card and stay on ${score}. The battlefield still counts as scored.${esc(team)}</p><p class="sheet-note">Scored this turn before this conquer: ${before} of ${game.battlefields}. Counting it: ${Math.min(after, game.battlefields)} of ${game.battlefields}.</p><div class="stack"><button type="button" class="${takeClass} btn-block" data-action="final-take" ${complete ? 'data-autofocus' : ''}>Scored every battlefield</button><button type="button" class="${drawClass} btn-block" data-action="final-draw" ${complete ? '' : 'data-autofocus'}>Draw a card instead</button><button type="button" class="btn btn-quiet" data-action="close">Cancel</button></div>`);
}

function holdsSheet(game: GameState, playerId: string): string {
  const player = playerById(game, playerId);
  const buttons = [`<button type="button" class="btn btn-ghost btn-block wide" data-action="holds" data-n="0" data-autofocus>No holds</button>`];
  for (let count = 1; count <= game.battlefields; count += 1) {
    buttons.push(`<button type="button" class="btn btn-hold" data-action="holds" data-n="${count}">+${count} Hold${count === 1 ? '' : 's'}</button>`);
  }
  const closing = scoreOf(game, playerId) + game.battlefields >= game.target
    ? '<p class="sheet-note">Holds are not limited by the final-point rule. Enough of them win the game.</p>'
    : '';
  const opening = game.turn === 1 ? '<p class="sheet-note">Opening turn. Count only battlefields already controlled. That is usually none.</p>' : '';
  return sheet('Beginning phase', `${esc(player?.name ?? 'Player')} · Turn ${game.turn}`, `<p>Score one point for each battlefield still held.</p>${opening}${closing}<div class="hold-grid">${buttons.join('')}</div>`);
}

function adjustSheet(game: GameState, playerId: string): string {
  const player = playerById(game, playerId);
  const score = scoreOf(game, playerId);
  return sheet(`Adjust ${player?.name ?? 'score'}`, `${score} / ${game.target}`, `<div class="adjust-grid"><button type="button" class="btn btn-ghost" data-action="score" data-player="${playerId}" data-delta="-1" data-reason="adjust" ${score <= 0 ? 'disabled' : ''}>−1</button><button type="button" class="btn btn-gold" data-action="score" data-player="${playerId}" data-delta="1" data-reason="adjust" data-autofocus>+1</button><button type="button" class="btn btn-ghost btn-block" data-action="score" data-player="${playerId}" data-delta="1" data-reason="other">Spell / burn out +1</button></div><p class="sheet-note">Use +1 and −1 to correct the tally. A spell, or a point from an opponent burning out, can be the winning point. It is not a conquer, so the final-point rule does not apply. Points do not go below 0.</p><button type="button" class="btn btn-quiet btn-block" data-action="close">Close</button>`);
}

function sheet(title: string, kicker: string, body: string): string {
  return `<div class="sheet-root" role="presentation"><div class="sheet" role="dialog" aria-modal="true" aria-label="${esc(title)}"><div class="grabber" aria-hidden="true"></div>${kicker ? `<p class="section-kicker">${kicker}</p>` : ''}<h2>${esc(title)}</h2>${body}</div></div>`;
}
