<!-- agent-layout:map:v1 -->
# Agent guide for SalesSquad/halyard

## Purpose and ownership

This guide covers work in `SalesSquad/halyard`.
A browser ship and score game with optional information and story effects.
Start with the project description in [`README.md`](../../README.md).
Confirm the responsible maintainer through the current project assignment or pull request.

## Source map

- Project contents — [`src`](../../src), [`server`](../../server), [`scripts`](../../scripts), [`migrations`](../../migrations), [`public`](../../public).
- Project definition — [`package.json`](../../package.json).

## Develop and verify

Read [`README.md`](../../README.md) before selecting a change.
The root [`package.json`](../../package.json) declares `npm run test`. Review its implementation and run the relevant check for the change.

## Research and handoff

Check prior issues, pull requests, source material and verified results before repeating work. Keep private inputs with their authorized owner. Record the source revision, result, evidence and remaining limits in the current task or pull request.
<!-- agent-layout:map:end sha256=2bc4abd56252a631ab0dc0abbf264c4b4fdd21d52f130ec4ab05b6fcd347c4ae -->


## Project-specific routes

- [`src/components/HalyardGame.tsx`](../../src/components/HalyardGame.tsx): game surface.
- [`src/game/engine.ts`](../../src/game/engine.ts): gameplay state.
- [`src/game/scores.ts`](../../src/game/scores.ts): browser-local score storage.
- [`package.json`](../../package.json): declared build and verification commands.

**Verification and limits**

- Run `npm run typecheck` and use the locked dependencies for the build.
- Exercise keyboard and touch, waves, upgrades, reload and denied/partial telemetry in a browser.

Historical source or mock responses do not prove provider or telemetry uptime. Use synthetic fixtures for routine checks.

For share-card changes, use the [tracked brand handoff](../brand-asset-handoff.md). The repo tests use isolated site and app-env fixtures rather than generated workspace files.
