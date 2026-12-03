import { useEffect, useRef, useState } from "react";
import { Pause, Volume2, VolumeX } from "lucide-react";
import { EMPTY_HUD, Game, type Hud } from "@/game/engine";
import { askQuartermaster, type QuartermasterAsk } from "@/game/quartermaster";
import type { ScoreRow } from "@/game/scores";

function fmt(n: number) {
  return n.toLocaleString("en-US");
}

function Board({ rows }: { rows: ScoreRow[] }) {
  if (rows.length === 0) return <p className="board-empty">No records yet.</p>;
  return (
    <ol className="board">
      {rows.map((row, i) => (
        <li key={`${row.at}-${row.name}-${i}`}>
          <span>{i + 1}</span>
          <span>{row.name}</span>
          <span>{fmt(row.score)}</span>
          <span>W{row.wave}</span>
        </li>
      ))}
    </ol>
  );
}

export function HalyardGame() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const gameRef = useRef<Game | null>(null);
  const [ready, setReady] = useState(false);
  const [hud, setHud] = useState<Hud>(EMPTY_HUD);
  const [name, setName] = useState("");
  const [showRecords, setShowRecords] = useState(false);
  const [stick, setStick] = useState({ x: 0, y: 0 });
  const [firing, setFiring] = useState(false);
  const [qm, setQm] = useState<{
    kind: "brief" | "log" | "sky";
    line: string;
    lines: string[];
  } | null>(null);
  const [qmBusy, setQmBusy] = useState(false);
  const [qmError, setQmError] = useState<string | null>(null);
  const origin = useRef<{ x: number; y: number } | null>(null);
  const voice = useRef<HTMLAudioElement | null>(null);
  const mutedRef = useRef(false);
  const askToken = useRef(0);
  mutedRef.current = hud.muted;

  function stopVoice() {
    voice.current?.pause();
    voice.current = null;
  }

  async function speak(ask: QuartermasterAsk) {
    const token = ++askToken.current;
    setQmBusy(true);
    setQmError(null);
    try {
      const reply = await askQuartermaster({ data: ask });
      if (token !== askToken.current) return;
      if (!reply.ok) {
        setQmError(reply.error);
        return;
      }
      setQm({ kind: ask.kind, line: reply.line, lines: reply.lines });
      stopVoice();
      if (reply.audio && !mutedRef.current) {
        const audio = new Audio(`data:audio/mpeg;base64,${reply.audio}`);
        audio.volume = 0.85;
        voice.current = audio;
        void audio.play().catch(() => undefined);
      }
    } catch {
      if (token === askToken.current) setQmError("The quartermaster is quiet.");
    } finally {
      if (token === askToken.current) setQmBusy(false);
    }
  }

  function launch(mode: "start" | "restart") {
    stopVoice();
    askToken.current += 1;
    setQm(null);
    setQmError(null);
    setQmBusy(false);
    if (mode === "restart") gameRef.current?.restart();
    else gameRef.current?.start();
  }

  function toTitle() {
    stopVoice();
    askToken.current += 1;
    setQm(null);
    setQmError(null);
    setQmBusy(false);
    gameRef.current?.title();
  }

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const game = new Game(canvas, setHud);
    gameRef.current = game;
    setReady(true);
    return () => {
      askToken.current += 1;
      voice.current?.pause();
      game.destroy();
      gameRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (hud.phase === "over") setName("");
  }, [hud.phase]);

  function stickDown(e: React.PointerEvent<HTMLDivElement>) {
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    origin.current = { x: e.clientX, y: e.clientY };
    setStick({ x: 0, y: 0 });
    gameRef.current?.setStick(0, 0);
  }

  function stickMove(e: React.PointerEvent<HTMLDivElement>) {
    if (!origin.current) return;
    const dx = e.clientX - origin.current.x;
    const dy = e.clientY - origin.current.y;
    const max = 46;
    const len = Math.hypot(dx, dy) || 1;
    const cl = Math.min(max, len);
    const nx = (dx / len) * cl;
    const ny = (dy / len) * cl;
    setStick({ x: nx, y: ny });
    const mag = Math.min(1, len / max);
    if (mag < 0.18) gameRef.current?.setStick(0, 0);
    else {
      const s = (mag - 0.18) / 0.82;
      gameRef.current?.setStick((dx / len) * s, (dy / len) * s);
    }
  }

  function stickUp() {
    origin.current = null;
    setStick({ x: 0, y: 0 });
    gameRef.current?.setStick(0, 0);
  }

  const playing = hud.phase === "playing";
  const spread = hud.multi > 0 ? `Spread ${Math.ceil(hud.multi)}s` : "";
  const wave = hud.waveProgress;

  return (
    <div className="game-root">
      <canvas ref={canvasRef} aria-hidden="true" />
      <div className="overlay">
        {playing && (
          <div className="hud">
            <div>
              <p className="stat" aria-live="polite">
                {fmt(hud.score)}
              </p>
              <p className="meta">
                Wave {hud.wave}
                {hud.combo > 1 ? ` · ×${hud.combo}` : ""}
              </p>
              <div className="wave-progress">
                <progress aria-label={`Wave ${hud.wave} cleared`} max={wave.total} value={wave.cleared} />
                <p className="meta">
                  {wave.seconds > 0
                    ? `Next wave in ${wave.seconds}s`
                    : `${wave.remaining} ${wave.remaining === 1 ? "hostile" : "hostiles"} left`}
                </p>
              </div>
              <div className="pips" aria-label={`${hud.lives} lives`}>
                {[0, 1, 2].map((i) => (
                  <span key={i} className={i < hud.lives ? "pip" : "pip off"} />
                ))}
              </div>
              <div className="chips">
                {hud.shield > 0 && <span className="chip">Shield {hud.shield}</span>}
                {hud.multi > 0 && <span className="chip">{spread}</span>}
                {hud.speed > 0 && <span className="chip">Speed {Math.ceil(hud.speed)}s</span>}
              </div>
            </div>
            <button
              type="button"
              className="icon-btn"
              aria-label="Pause"
              onClick={() => gameRef.current?.togglePause()}
            >
              <Pause size={18} strokeWidth={1.75} />
            </button>
          </div>
        )}

        {playing && hud.banner && <p className="banner">{hud.banner}</p>}
        {hud.phase === "title" && (
          <div className="center-wrap">
            <section className="panel" aria-labelledby="title">
              <h1 id="title">Halyard</h1>
              <p className="lede">Fly the lane. Outlast the waves.</p>
              {qmBusy && <p className="best" role="status">Contacting the quartermaster…</p>}
              {qm?.kind === "brief" && <p className="sky" aria-live="polite">{qm.line}</p>}
              {qm?.kind === "sky" && (
                <>
                  <p className="sky">{qm.line}</p>
                  {qm.lines.length > 0 && (
                    <ul className="sky-facts">
                      {qm.lines.map((item) => (
                        <li key={item}>{item}</li>
                      ))}
                    </ul>
                  )}
                </>
              )}
              {qmError && <p className="best">{qmError}</p>}
              {showRecords ? (
                <>
                  <Board rows={hud.scores} />
                  <p className="best">Kept on this device.</p>
                  <div className="stack">
                    <button type="button" className="btn btn-ghost" onClick={() => setShowRecords(false)}>
                      Back
                    </button>
                  </div>
                </>
              ) : (
                <>
                  <div className="stack">
                    <button type="button" className="btn btn-primary" disabled={!ready} onClick={() => launch("start")}>
                      Start
                    </button>
                    <button type="button" className="btn btn-ghost" onClick={() => setShowRecords(true)}>
                      Records
                    </button>
                    <button
                      type="button"
                      className="btn btn-ghost"
                      disabled={!ready || qmBusy}
                      onClick={() => void speak({ kind: "brief" })}
                    >
                      Hear the briefing
                    </button>
                    <button
                      type="button"
                      className="btn btn-ghost"
                      disabled={!ready || qmBusy}
                      onClick={() => void speak({ kind: "sky" })}
                    >
                      Scan the sky
                    </button>
                  </div>
                  <ul className="help">
                    <li className="fine-only">WASD or arrows fly. The pointer aims. Space or click fires.</li>
                    <li className="fine-only">Hold the pointer to glide toward it.</li>
                    <li>Stick and fire on touch. Spread, shield, and speed drop from wrecks.</li>
                    <li>Esc pauses. Flight and records work offline; briefing and sky scan are optional.</li>
                    <li>Scan the sky reads the station, the field, and the next launch.</li>
                  </ul>
                  {hud.best > 0 && <p className="best">Best {fmt(hud.best)}</p>}
                  <p className="best">Kept on this device.</p>
                </>
              )}
            </section>
          </div>
        )}

        {hud.phase === "paused" && (
          <div className="center-wrap">
            <div className="scrim" onClick={() => gameRef.current?.togglePause()} />
            <section className="panel" aria-labelledby="paused-title">
              <h2 id="paused-title">Paused</h2>
              <p className="lede">Wave {hud.wave}</p>
              {qm?.kind === "brief" && <p className="lede">{qm.line}</p>}
              <div className="stack">
                <button type="button" className="btn btn-primary" onClick={() => gameRef.current?.togglePause()}>
                  Resume
                </button>
                <button type="button" className="btn btn-ghost" onClick={() => launch("restart")}>
                  Restart
                </button>
                <button type="button" className="btn btn-ghost" onClick={() => gameRef.current?.toggleMute()} aria-pressed={hud.muted}>
                  {hud.muted ? <VolumeX size={16} strokeWidth={1.75} /> : <Volume2 size={16} strokeWidth={1.75} />}
                  {hud.muted ? "Sound off" : "Sound on"}
                </button>
                <button
                  type="button"
                  className="btn btn-ghost"
                  onClick={() => gameRef.current?.toggleAutoFire()}
                  aria-pressed={hud.autoFire}
                >
                  {hud.autoFire ? "Auto-fire on" : "Auto-fire off"}
                </button>
              </div>
              <Board rows={hud.scores} />
              <p className="best">Kept on this device.</p>
            </section>
          </div>
        )}

        {hud.phase === "over" && (
          <div className="center-wrap">
            <section className="panel" aria-labelledby="over-title">
              <h2 id="over-title">Lane closed</h2>
              <p className="score-xl">{fmt(hud.score)}</p>
              <dl className="flight-summary" aria-label="Flight summary">
                <div><dt>Flight time</dt><dd>{hud.flight.timeLabel}</dd></div>
                <div><dt>Waves cleared</dt><dd>{hud.flight.wavesCleared}</dd></div>
                <div><dt>Final wave</dt><dd>{hud.wave}</dd></div>
              </dl>
              <div className="stack">
                <button type="button" className="btn btn-primary" onClick={() => launch("restart")}>
                  Again
                </button>
              </div>
              {hud.qualifies && !hud.saved && (
                <form
                  className="stack"
                  onSubmit={(e) => {
                    e.preventDefault();
                    gameRef.current?.commit(name);
                  }}
                >
                  <input
                    className="field"
                    value={name}
                    maxLength={16}
                    placeholder="Call sign"
                    aria-label="Call sign"
                    autoComplete="nickname"
                    onChange={(e) => {
                      setName(e.target.value);
                      gameRef.current?.setPending(e.target.value);
                    }}
                  />
                  <button type="submit" className="btn btn-primary">
                    Save record
                  </button>
                </form>
              )}
              {hud.saved && <p className="lede">Logged.</p>}
              {qm && <p className="lede">{qm.line}</p>}
              {qmError && <p className="best">{qmError}</p>}
              <Board rows={hud.scores} />
              <div className="stack">
                <button
                  type="button"
                  className="btn btn-ghost"
                  disabled={!ready || qmBusy}
                  onClick={() => void speak({ kind: "log", score: hud.score, wave: hud.wave })}
                >
                  {qmBusy ? "Listening" : "Hear the log"}
                </button>
                <button type="button" className="btn btn-ghost" onClick={toTitle}>
                  Title
                </button>
              </div>
            </section>
          </div>
        )}

        {playing && (
          <>
            <div
              className="stick"
              aria-hidden="true"
              onPointerDown={stickDown}
              onPointerMove={stickMove}
              onPointerUp={stickUp}
              onPointerCancel={stickUp}
            >
              <span className="nub" style={{ transform: `translate(${stick.x}px, ${stick.y}px)` }} />
            </div>
            <button
              type="button"
              className={firing ? "fire held" : "fire"}
              onPointerDown={(e) => {
                e.preventDefault();
                e.currentTarget.setPointerCapture(e.pointerId);
                setFiring(true);
                gameRef.current?.setFireButton(true);
              }}
              onPointerUp={() => {
                setFiring(false);
                gameRef.current?.setFireButton(false);
              }}
              onPointerCancel={() => {
                setFiring(false);
                gameRef.current?.setFireButton(false);
              }}
            >
              Fire
            </button>
          </>
        )}
      </div>
    </div>
  );
}
