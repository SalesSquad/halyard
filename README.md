# Halyard

A top-down space shooter. Fly the lane, outlast the waves, and keep the record on this device.

- **Fly** with WASD or the arrows. Hold the pointer to glide toward it. On a touch screen, use the stick.
- **Aim** with the pointer. **Fire** with Space, click, or the Fire button.
- The wave gauge counts both active and still-incoming opponents. Between waves it shows the countdown to the next wave.
- Waves send scouts, then raiders and heavy gunships. Wrecks can drop **Spread**, **Shield**, or **Speed**.
- Three lives. Esc pauses. A strong run can leave a call sign on the local board.
- Start and Replay do not contact a provider. **Hear the briefing**, **Hear the log**, and **Scan the sky** explicitly ask the online quartermaster; play and local records still work when those services are unavailable.
- **Scan the sky** reads the live station, the geomagnetic field, and the next launch. The quartermaster speaks only those facts.


Verify the offline launch flow with `HALYARD_CHROME=/path/to/chromium node scripts/halyard-offline-browser.mjs`, or omit the binary override with Playwright's browser installed. It blocks third-party traffic and intercepts the opt-in briefing with a synthetic unavailable response.

## Arcade reference and verification

[Poncle's Vampire Survivors overview](https://poncle.games/vampire-survivors) and the [App Store listing](https://apps.apple.com/us/app/vampire-survivors/id6444525702) describe survival duration and value carried from one run to the next. Halyard uses that as a design reference, not a claim about their end-screen layout: its debrief shows active flight time, waves cleared and the final wave, with **Again** ahead of record keeping and optional online audio. Pauses and the title screen do not add flight time. Scoring and the save format are unchanged.
