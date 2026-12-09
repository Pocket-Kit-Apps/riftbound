# Rift Ledger

Offline score tracker for Riftbound table games. It is an installable PWA: after the first load it keeps working with the network off. Scores stay on the device. There is no account and no tracking.

Unofficial fan tool. Not affiliated with Riot Games. The icon is original artwork.

This project is provided as-is, without warranty, and is not maintained. Issues and pull requests are not monitored. You are welcome to fork it and make your own changes under the MIT license.

## Features

- Presets for a 1v1 Duel (8 points), 3-player Skirmish (8), 4-player War (8), and 2v2 Magma Chamber (11, shared team score). The point target and battlefield count can be changed.
- Large score panels with +1/−1, Conquer, and Hold. Long-press a score, or tap Adjust, for a correction or a spell / burn-out point.
- In a Duel, the far panel can turn 180° so two people can share one phone.
- Turn counter, End turn, and an optional prompt for battlefields held at the start of a turn.
- At the final point, Conquer asks whether every battlefield was scored. Choosing to draw a card logs that result and does not add the point.
- Win screen, rematch with the same players, and an optional best of 3 (first to 2 game wins).
- Undo, redo, and a timestamped event log.
- Match history and wins by player, by Legend, and by best-of-3 match.
- The screen stays awake during a game when the browser allows a Wake Lock. Tap vibration can be turned off.
- JSON export and import of the whole ledger from Settings.

## Data stays on the device

Games, settings, and history are stored in IndexedDB in the database named `riftbound`. Nothing is sent to a server. There are no accounts, no analytics, and no external fonts or network calls during play.

## Build and run locally

```bash
npm ci
npm run dev
```

Open http://127.0.0.1:4317/riftbound/ . The dev server uses the same `/riftbound/` base path as the production build.

```bash
npm test
npm run build
npm run preview
```

`npm run build` writes the static site to `dist/`.

## Deploy your own copy on GitHub Pages

This copy is set up for `https://pocket-kit-apps.github.io/riftbound/`. Vite `base`, the web manifest `scope`, `start_url`, and `id`, and the service worker scope are `/riftbound/`.

To publish it on a different repository path:

1. In `vite.config.ts`, set `base` to `/your-repo-name/` (leading and trailing slashes).
2. Set the manifest `scope`, `start_url`, and `id` to that same path.
3. Set the service worker `scope` to that same path. In this project that value is the `scope` option passed to the PWA plugin, which defaults to the Vite base when you change it there, and is also set explicitly to `/riftbound/`.
4. Update `devOptions.navigateFallbackAllowlist` if you use the dev service worker, so it matches the new path.
5. Run `npm ci && npm run build`.
6. Publish the **contents** of `dist/` (not the `dist` folder itself) so GitHub Pages serves them at `https://<your-account>.github.io/your-repo-name/`.

Keep the IndexedDB database name `riftbound` if this app will share an origin with other apps. Renaming it gives this app its own database.

## Rules notes

Scoring follows the public text of the Riftbound Core Rules dated 9 October 2026 (Radiance), rules 194, 469–474, and 487–491.

- Conquer and Hold are each 1 point, once per battlefield per turn.
- The Victory Score is 8 in a Duel, a Match, Skirmish, and War. Magma Chamber is 11, and teammates share one score.
- You win with at least the Victory Score and strictly more points than every opponent. A tie continues. The Core Rules check that at cleanup. This tracker calls it as soon as one side is alone at or past the target.
- A conquer from one point below the Victory Score, or from the Victory Score itself, scores only if that player has scored every battlefield this turn. Otherwise they draw a card. The battlefield still counts as scored. Holds, spells, and burn-out points are not limited.
- Points do not go below 0.

The tracker does not know which physical battlefield was scored, so the final-point sheet asks the table to confirm. Card draw and rune channeling are reminders only.
