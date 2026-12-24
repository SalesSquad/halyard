# Halyard

A top-down space shooter for the browser: waves, upgrades and a score board kept on the device (`halyard-scores-v1` in
localStorage). It is built on a generic app-builder template (TanStack Start, React, Vite, Nitro with the Vercel preset).
Most of `src/lib` (auth, database, multiplayer, app data) is that template; the game is `src/game`,
`src/components/HalyardGame.tsx` and `src/routes/index.tsx`.

## Check

Node 26, from the repository root:

```sh
npm ci && npm run typecheck && npm test
```

`npm test` needs no network or keys. `npm run lint` is not clean (7 errors), so do not read them as
your own regression; `npm run build` is separate. The browser run is
`node scripts/halyard-offline-browser.mjs` and needs Chromium (`HALYARD_CHROME` or Playwright's own).

## What breaks easily

- Start and replay must not contact any provider. Only the explicit buttons reach the server function in
  `src/game/quartermaster.ts`, which uses `XAI_API_KEY` (api.x.ai) and the public feeds in `src/game/telemetry.ts`.
  Play and the score board must work when all of them fail.
- Run Vite through the npm scripts. They go through `scripts/with-app-env.mjs`, so that dev and build agree on
  `VITE_AUTH_ENABLED`; a direct `vite` call does not.
- `npm run build` also runs `scripts/migrate.mjs`, which applies `migrations/*.sql` when `DATABASE_URL` is set. Unset it
  for a local build.
- The dev server's `0.0.0.0:8080` and `serverDir: "./server"` in `vite.config.ts` are part of the preview and PWA
  install page; see the comments there. `startup.sh` and `docs/brand-asset-handoff.md` assume the builder's `/workspace`
  checkout. Comments that point to "AGENTS.md" sections come from the template and have no counterpart here.
- `.gitignore` lists `AGENTS.md`; this file is tracked anyway.

<!-- agent-layout:entry:v1 -->
Read the [project agent guide](docs/agent/README.md) for ownership, implementation paths, checks and research handoff.
<!-- agent-layout:entry:end sha256=60ce9be3bafb1a943322cf7408e80073d1a46ad240d13fa86437f6a760d408c3 -->
