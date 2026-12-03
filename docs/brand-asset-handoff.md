# Halyard brand assets

## Brand-asset pass

Use `/workspace/.grok/og-pending` as a progress marker, not a gate. The
marker is stale after 10 minutes. Never `wait_tasks` or `get_task_output`
to wait for a brand-asset task; inspect the checked-in assets and continue the
app verification independently. This is the Halyard repository contract. It
does not require private workspace skills in a fresh checkout.

Stage replacements under `/workspace/.grok/` on the same filesystem as the
app, outside `public/`. Move the staged assets into place with the atomic
handoff script; do not write a partially generated file over a live asset.

```sh
node scripts/write-atomic.mjs /workspace/.grok/og.jpg.tmp public/og.jpg
node scripts/write-atomic.mjs /workspace/.grok/x-banner.jpg.tmp public/x-banner.jpg
node scripts/write-atomic.mjs /workspace/.grok/site.json.tmp src/lib/og/site.json
node scripts/brand-check.mjs --game
```
