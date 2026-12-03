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
