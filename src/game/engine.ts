import { summarizeFlight } from "./flight-summary.mjs";
import { waveProgress } from "./wave-progress.mjs";
import { AudioBus } from "./audio";
import { callSign, loadScores, qualifies, saveScore, type ScoreRow } from "./scores";

export type Phase = "title" | "playing" | "paused" | "over";

export type Hud = {
  phase: Phase;
  score: number;
  best: number;
  wave: number;
  waveProgress: ReturnType<typeof waveProgress>;
  flight: ReturnType<typeof summarizeFlight>;
  lives: number;
  shield: number;
  multi: number;
  speed: number;
  combo: number;
  banner: string;
  muted: boolean;
  autoFire: boolean;
  qualifies: boolean;
  saved: boolean;
  scores: ScoreRow[];
};

export const EMPTY_HUD: Hud = {
  phase: "title",
  score: 0,
  best: 0,
  wave: 1,
  waveProgress: waveProgress(7, 7, [], 0),
  flight: summarizeFlight(0, 0),
  lives: 3,
  shield: 0,
  multi: 0,
  speed: 0,
  combo: 1,
  banner: "",
  muted: false,
  autoFire: false,
  qualifies: false,
  saved: false,
  scores: [],
};

type Kind = "scout" | "raider" | "heavy";

type Bullet = {
  on: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  friendly: boolean;
  dmg: number;
  life: number;
};

type Enemy = {
  on: boolean;
  kind: Kind;
  x: number;
  y: number;
  vx: number;
  vy: number;
  hp: number;
  maxHp: number;
  r: number;
  size: number;
  speed: number;
  aim: number;
  shoot: number;
  shootCd: number;
  flash: number;
  phase: number;
  elite: boolean;
  score: number;
};

type PickupKind = "multi" | "shield" | "speed";

type Pickup = {
  on: boolean;
  kind: PickupKind;
  x: number;
  y: number;
  life: number;
  phase: number;
};

type Particle = {
  on: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  max: number;
  size: number;
  tone: number;
};

type Floater = {
  on: boolean;
  x: number;
  y: number;
  text: string;
  life: number;
};

type Star = { x: number; y: number; z: number; s: number; a: number };

const STEP = 1 / 60;

const STAT = {
  scout: { hp: 1, r: 15, speed: 168, shoot: 0, score: 100, size: 46 },
  raider: { hp: 3, r: 19, speed: 112, shoot: 1.65, score: 220, size: 60 },
  heavy: { hp: 8, r: 28, speed: 74, shoot: 2.05, score: 460, size: 88 },
} as const;

declare global {
  interface Window {
    __controlsTest?: {
      getYaw: () => number;
      getSpeed: () => number;
      getX: () => number;
      getY: () => number;
      setKeys: (codes: string[]) => void;
      setSteer?: (v: number) => void;
    };
  }
}

function makePool<T>(n: number, create: () => T): T[] {
  return Array.from({ length: n }, create);
}

export class Game {
  private ctx: CanvasRenderingContext2D;
  private raf = 0;
  private last = 0;
  private acc = 0;
  private hudAcc = 0;
  private dpr = 1;
  private w = 800;
  private h = 600;
  private u = 1;
  private time = 0;
  private flightTicks = 0;
  private wavesCleared = 0;
  private reduced = false;

  private phase: Phase = "title";
  private score = 0;
  private wave = 1;
  private combo = 1;
  private comboT = 0;
  private banner = "";
  private bannerT = 0;
  private toSpawn = 0;
  private waveSize = 7;
  private spawnT = 0;
  private clearDelay = 0;
  private shake = 0;
  private hitStop = 0;
  private qualifiesNow = false;
  private finishedAt = 0;
  private saved = false;
  private scores: ScoreRow[] = [];
  private best = 0;
  private autoFire = false;
  private yawCache = Math.PI / 2;
  private qaSteer = 0;
  private probe: NonNullable<Window["__controlsTest"]> | null = null;

  private audio = new AudioBus();
  private keys = new Set<string>();
  private qaKeys: Set<string> | null = null;
  private pointers = new Map<number, { x: number; y: number; touch: boolean }>();
  private aimX = 0;
  private aimY = 0;
  private aimValid = false;
  private stickX = 0;
  private stickY = 0;
  private fireButton = false;

  private player = {
    x: 400,
    y: 420,
    vx: 0,
    vy: 0,
    aim: -Math.PI / 2,
    lives: 3,
    invuln: 0,
    shield: 0,
    multiT: 0,
    multiLv: 0,
    speedT: 0,
    fireCd: 0,
    muzzle: 0,
    alive: true,
  };

  private bullets: Bullet[];
  private enemies: Enemy[];
  private pickups: Pickup[];
  private particles: Particle[];
  private floaters: Floater[];
  private stars: Star[] = [];
  private images = new Map<string, HTMLImageElement>();
  private bCursor = 0;
  private pCursor = 0;
  private eCursor = 0;
  private kCursor = 0;
  private fCursor = 0;

  private ro: ResizeObserver | null = null;
  private onHud: (hud: Hud) => void;
  private onResize: () => void;
  private onKeyDown: (e: KeyboardEvent) => void;
  private onKeyUp: (e: KeyboardEvent) => void;
  private onBlur: () => void;
  private onVis: () => void;
  private onPointerDown: (e: PointerEvent) => void;
  private onPointerMove: (e: PointerEvent) => void;
  private onPointerUp: (e: PointerEvent) => void;

  constructor(private canvas: HTMLCanvasElement, onHud: (hud: Hud) => void) {
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Canvas is unavailable");
    this.ctx = ctx;
    this.onHud = onHud;
    this.reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    this.scores = loadScores();
    this.best = this.scores[0]?.score ?? 0;
    try {
      this.audio.muted = localStorage.getItem("halyard-muted") === "1";
      const af = localStorage.getItem("halyard-autofire");
      if (af === "1") this.autoFire = true;
      else if (af === "0") this.autoFire = false;
      else this.autoFire = window.matchMedia("(pointer: coarse)").matches;
    } catch {
      this.autoFire = false;
    }

    this.bullets = makePool(240, () => ({
      on: false, x: 0, y: 0, vx: 0, vy: 0, r: 3, friendly: true, dmg: 1, life: 0,
    }));
    this.enemies = makePool(48, () => ({
      on: false, kind: "scout" as Kind, x: 0, y: 0, vx: 0, vy: 0, hp: 1, maxHp: 1,
      r: 16, size: 40, speed: 100, aim: 0, shoot: 0, shootCd: 1, flash: 0, phase: 0,
      elite: false, score: 100,
    }));
    this.pickups = makePool(16, () => ({
      on: false, kind: "shield" as PickupKind, x: 0, y: 0, life: 0, phase: 0,
    }));
    this.particles = makePool(360, () => ({
      on: false, x: 0, y: 0, vx: 0, vy: 0, life: 0, max: 1, size: 2, tone: 0,
    }));
    this.floaters = makePool(24, () => ({ on: false, x: 0, y: 0, text: "", life: 0 }));

    this.loadImages();
    this.onResize = () => this.resize();
    this.onKeyDown = (e) => this.keyDown(e);
    this.onKeyUp = (e) => this.keyUp(e);
    this.onBlur = () => {
      this.keys.clear();
      this.pointers.clear();
      this.fireButton = false;
    };
    this.onVis = () => {
      this.audio.resume();
      if (document.hidden && this.phase === "playing") this.setPhase("paused");
    };
    this.onPointerDown = (e) => this.pointerDown(e);
    this.onPointerMove = (e) => this.pointerMove(e);
    this.onPointerUp = (e) => this.pointerUp(e);

    window.addEventListener("keydown", this.onKeyDown);
    window.addEventListener("keyup", this.onKeyUp);
    window.addEventListener("blur", this.onBlur);
    document.addEventListener("visibilitychange", this.onVis);
    canvas.addEventListener("pointerdown", this.onPointerDown);
    canvas.addEventListener("pointermove", this.onPointerMove);
    canvas.addEventListener("pointerup", this.onPointerUp);
    canvas.addEventListener("pointercancel", this.onPointerUp);
    canvas.addEventListener("contextmenu", (e) => e.preventDefault());
    this.ro = new ResizeObserver(this.onResize);
    this.ro.observe(canvas);
    this.resize();
    this.placePlayer(true);
    this.probe = {
      getYaw: () => this.getYaw(),
      getSpeed: () => Math.hypot(this.player.vx, this.player.vy),
      getX: () => this.player.x,
      getY: () => this.player.y,
      setKeys: (codes) => {
        this.qaKeys = new Set(codes);
      },
      setSteer: (v) => {
        this.qaSteer = Math.max(-1, Math.min(1, v));
      },
    };
    window.__controlsTest = this.probe;
    this.emit();
    this.raf = requestAnimationFrame((t) => this.frame(t));
  }

  destroy() {
    cancelAnimationFrame(this.raf);
    this.ro?.disconnect();
    window.removeEventListener("keydown", this.onKeyDown);
    window.removeEventListener("keyup", this.onKeyUp);
    window.removeEventListener("blur", this.onBlur);
    document.removeEventListener("visibilitychange", this.onVis);
    this.canvas.removeEventListener("pointerdown", this.onPointerDown);
    this.canvas.removeEventListener("pointermove", this.onPointerMove);
    this.canvas.removeEventListener("pointerup", this.onPointerUp);
    this.canvas.removeEventListener("pointercancel", this.onPointerUp);
    if (window.__controlsTest === this.probe) delete window.__controlsTest;
  }

  start() {
    this.audio.unlock();
    this.resetRun();
    this.setPhase("playing");
  }

  title() {
    if (this.phase === "over") this.commit(this.pending);
    this.setPhase("title");
  }

  togglePause() {
    this.audio.unlock();
    if (this.phase === "playing") this.setPhase("paused");
    else if (this.phase === "paused") this.setPhase("playing");
  }

  restart() {
    this.audio.unlock();
    if (this.phase === "over") this.commit(this.pending);
    this.resetRun();
    this.setPhase("playing");
  }

  toggleMute() {
    this.audio.unlock();
    this.audio.setMuted(!this.audio.muted);
    this.emit();
  }

  toggleAutoFire() {
    this.autoFire = !this.autoFire;
    try {
      localStorage.setItem("halyard-autofire", this.autoFire ? "1" : "0");
    } catch {
      /* ignore */
    }
    this.emit();
  }

  pending = "";

  setPending(name: string) {
    this.pending = name;
  }

  commit(name: string) {
    if (this.saved || this.score <= 0 || !this.qualifiesNow) return;
    const row = {
      name: callSign(name),
      score: this.score,
      wave: this.wave,
      at: this.finishedAt,
    };
    const result = saveScore(row);
    this.scores = result.rows;
    this.qualifiesNow = result.accepted;
    if (result.accepted) this.best = Math.max(this.best, this.score);
    this.saved = result.accepted;
    this.emit();
  }

  setStick(x: number, y: number) {
    this.stickX = x;
    this.stickY = y;
  }

  setFireButton(down: boolean) {
    this.fireButton = down;
    if (down) this.audio.unlock();
  }

  private setPhase(phase: Phase) {
    this.phase = phase;
    if (phase !== "playing") {
      this.keys.clear();
      this.stickX = 0;
      this.stickY = 0;
      this.fireButton = false;
    }
    this.emit();
  }

  private resetRun() {
    this.keys.clear();
    this.flightTicks = 0;
    this.wavesCleared = 0;
    this.score = 0;
    this.wave = 1;
    this.combo = 1;
    this.comboT = 0;
    this.banner = "Wave 1";
    this.bannerT = 1.7;
    this.clearDelay = 0;
    this.hitStop = 0;
    this.shake = 0;
    this.saved = false;
    this.qualifiesNow = false;
    this.finishedAt = 0;
    this.pending = "";
    this.player.lives = 3;
    this.player.shield = 0;
    this.player.multiT = 0;
    this.player.multiLv = 0;
    this.player.speedT = 0;
    this.player.fireCd = 0.25;
    this.player.muzzle = 0;
    this.player.alive = true;
    this.player.invuln = 1.15;
    this.player.vx = 0;
    this.player.vy = 0;
    this.player.aim = -Math.PI / 2;
    this.placePlayer(true);
    for (const b of this.bullets) b.on = false;
    for (const e of this.enemies) e.on = false;
    for (const p of this.pickups) p.on = false;
    for (const f of this.floaters) f.on = false;
    this.openWave(2.4);
  }

  private placePlayer(center: boolean) {
    const x = this.w * 0.5;
    const y = center ? this.h * 0.62 : this.h * 0.72;
    this.player.x = x;
    this.player.y = y;
    this.aimX = x;
    this.aimY = y - 80;
  }

  private openWave(grace = 0.55) {
    this.waveSize = Math.min(24, 5 + this.wave * 2);
    this.toSpawn = this.waveSize;
    this.spawnT = grace;
  }

  private emit() {
    const best = Math.max(this.best, this.scores[0]?.score ?? 0);
    this.onHud({
      phase: this.phase,
      score: this.score,
      best,
      wave: this.wave,
      waveProgress: waveProgress(this.waveSize, this.toSpawn, this.enemies, this.clearDelay),
      flight: summarizeFlight(this.flightTicks * STEP, this.wavesCleared),
      lives: this.player.lives,
      shield: this.player.shield,
      multi: this.player.multiT,
      speed: this.player.speedT,
      combo: this.combo,
      banner: this.bannerT > 0 ? this.banner : "",
      muted: this.audio.muted,
      autoFire: this.autoFire,
      qualifies: this.qualifiesNow,
      saved: this.saved,
      scores: this.scores.slice(),
    });
  }

  private loadImages() {
    for (const name of ["player", "scout", "raider", "heavy", "shield", "multi", "speed"]) {
      const img = new Image();
      img.decoding = "async";
      img.src = `/sprites/${name}.png`;
      this.images.set(name, img);
    }
  }

  private resize() {
    const rect = this.canvas.getBoundingClientRect();
    const w = Math.max(1, rect.width);
    const h = Math.max(1, rect.height);
    this.dpr = Math.min(2, window.devicePixelRatio || 1);
    const bw = Math.round(w * this.dpr);
    const bh = Math.round(h * this.dpr);
    if (this.canvas.width !== bw || this.canvas.height !== bh) {
      this.canvas.width = bw;
      this.canvas.height = bh;
    }
    const changed = Math.abs(this.w - w) > 2 || Math.abs(this.h - h) > 2;
    this.w = w;
    this.h = h;
    this.u = Math.min(w, h) / 780;
    if (changed || this.stars.length === 0) this.seedStars();
    if (this.phase === "title") this.placePlayer(false);
  }

  private seedStars() {
    const count = Math.max(70, Math.min(200, Math.round((this.w * this.h) / 6800)));
    this.stars = [];
    for (let i = 0; i < count; i++) {
      const z = i % 3;
      this.stars.push({
        x: Math.random() * this.w,
        y: Math.random() * this.h,
        z,
        s: [1.1, 1.6, 2.3][z],
        a: 0.28 + Math.random() * 0.62,
      });
    }
  }

  private held(code: string) {
    if (this.qaKeys) return this.qaKeys.has(code);
    return this.keys.has(code);
  }

  private typing(e: KeyboardEvent) {
    const t = e.target;
    if (!(t instanceof HTMLElement)) return false;
    return t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable;
  }

  private keyDown(e: KeyboardEvent) {
    if (e.defaultPrevented || this.typing(e)) return;
    const activate = e.code === "Enter" || e.code === "Space";
    // Let focused menu controls receive their normal keyboard click.
    if (activate && e.target instanceof Element && e.target.closest("button, a[href], summary")) {
      return;
    }
    if (e.code === "Escape" || e.code === "KeyP") {
      if (!e.repeat && (this.phase === "playing" || this.phase === "paused")) {
        this.togglePause();
      }
      return;
    }
    if (this.phase === "title" && activate) {
      e.preventDefault();
      if (!e.repeat) this.start();
      return;
    }
    if (this.phase !== "playing") return;
    if (["Space", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(e.code)) {
      e.preventDefault();
    }
    // A held key must not re-arm itself via auto-repeat after pause or blur.
    if (!e.repeat) this.keys.add(e.code);
  }

  private keyUp(e: KeyboardEvent) {
    this.keys.delete(e.code);
  }

  private local(e: PointerEvent) {
    const r = this.canvas.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  }

  private pointerDown(e: PointerEvent) {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    const p = this.local(e);
    this.pointers.set(e.pointerId, { ...p, touch: e.pointerType === "touch" });
    this.canvas.setPointerCapture(e.pointerId);
    if (e.pointerType !== "touch") {
      this.aimX = p.x;
      this.aimY = p.y;
      this.aimValid = true;
    }
    this.audio.unlock();
  }

  private pointerMove(e: PointerEvent) {
    const p = this.local(e);
    if (this.pointers.has(e.pointerId)) {
      this.pointers.set(e.pointerId, { ...p, touch: e.pointerType === "touch" });
    }
    if (e.pointerType !== "touch") {
      this.aimX = p.x;
      this.aimY = p.y;
      this.aimValid = true;
    }
  }

  private pointerUp(e: PointerEvent) {
    this.pointers.delete(e.pointerId);
  }

  private frame(t: number) {
    const dt = this.last === 0 ? 0 : Math.min(0.05, (t - this.last) / 1000);
    this.last = t;
    this.resize();
    if (this.phase === "playing" && this.w > 20 && this.h > 20) {
      this.acc += dt;
      if (this.acc > STEP * 5) this.acc = STEP * 5;
      let n = 0;
      while (this.acc >= STEP && n++ < 5) {
        this.step(STEP);
        this.acc -= STEP;
      }
      this.audio.tickMusic(dt, true);
      this.hudAcc += dt;
      if (this.hudAcc >= 0.12) {
        this.hudAcc = 0;
        this.emit();
      }
    } else {
      this.acc = 0;
      this.driftStars(dt, false);
      this.time += dt;
      if (this.shake > 0) this.shake *= Math.exp(-3.2 * dt);
      this.audio.tickMusic(dt, this.phase === "title");
    }
    this.render();
    this.raf = requestAnimationFrame((ts) => this.frame(ts));
  }

  private getYaw() {
    const s = Math.hypot(this.player.vx, this.player.vy);
    if (s > 8) this.yawCache = -Math.atan2(this.player.vy, this.player.vx);
    return this.yawCache;
  }

  private step(dt: number) {
    if (this.phase === "playing") this.flightTicks += 1;
    this.time += dt;
    if (this.hitStop > 0) {
      this.hitStop -= dt;
      this.decay(dt);
      return;
    }
    const u = this.u;
    const p = this.player;
    if (this.bannerT > 0) this.bannerT -= dt;
    if (p.invuln > 0) p.invuln -= dt;
    if (p.multiT > 0) {
      p.multiT -= dt;
      if (p.multiT <= 0) p.multiLv = 0;
    }
    if (p.speedT > 0) p.speedT -= dt;
    if (p.fireCd > 0) p.fireCd -= dt;
    if (p.muzzle > 0) p.muzzle -= dt;
    if (this.comboT > 0) {
      this.comboT -= dt;
      if (this.comboT <= 0) this.combo = 1;
    }

    let ix = 0;
    let iy = 0;
    if (this.held("KeyA") || this.held("ArrowLeft")) ix -= 1;
    if (this.held("KeyD") || this.held("ArrowRight")) ix += 1;
    if (this.held("KeyW") || this.held("ArrowUp")) iy -= 1;
    if (this.held("KeyS") || this.held("ArrowDown")) iy += 1;
    ix -= this.qaSteer;
    ix += this.stickX;
    iy += this.stickY;
    let len = Math.hypot(ix, iy);
    if (len > 1) {
      ix /= len;
      iy /= len;
      len = 1;
    }

    const touchOnly = this.pointers.size > 0 && [...this.pointers.values()].every((pt) => pt.touch);
    if (len < 0.12 && this.pointers.size > 0) {
      const pt = this.pointers.values().next().value;
      if (pt) {
        const dx = pt.x - p.x;
        const dy = pt.y - p.y;
        const d = Math.hypot(dx, dy);
        const stop = 34 * u;
        if (d > stop) {
          const s = Math.min(1, (d - stop) / (150 * u));
          ix = (dx / d) * s;
          iy = (dy / d) * s;
        }
      }
    }

    const max = (p.speedT > 0 ? 490 : 340) * u;
    const k = 1 - Math.exp(-9.5 * dt);
    p.vx += (ix * max - p.vx) * k;
    p.vy += (iy * max - p.vy) * k;
    if (Math.hypot(ix, iy) < 0.05) {
      const drag = Math.exp(-7 * dt);
      p.vx *= drag;
      p.vy *= drag;
    }
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    const margin = 26 * u;
    if (p.x < margin) { p.x = margin; p.vx = 0; }
    if (p.y < margin) { p.y = margin; p.vy = 0; }
    if (p.x > this.w - margin) { p.x = this.w - margin; p.vx = 0; }
    if (p.y > this.h - margin) { p.y = this.h - margin; p.vy = 0; }

    this.aimPlayer(touchOnly);
    const wantFire =
      p.alive &&
      (this.autoFire || this.held("Space") || this.fireButton || this.pointers.size > 0);
    if (wantFire && p.fireCd <= 0) this.fire();

    if (p.alive && (Math.hypot(p.vx, p.vy) > 40 || this.time % 0.2 < dt)) {
      this.thrust(dt);
    }

    this.stepBullets(dt);
    this.stepEnemies(dt);
    this.stepPickups(dt);
    this.stepWaves(dt);
    this.driftStars(dt, true);
    this.decay(dt);
    if (this.shake > 0) this.shake *= Math.exp(-3.4 * dt);
  }

  private aimPlayer(touchOnly: boolean) {
    const p = this.player;
    let ax = Math.cos(p.aim);
    let ay = Math.sin(p.aim);
    if (this.aimValid && !touchOnly) {
      ax = this.aimX - p.x;
      ay = this.aimY - p.y;
    } else {
      const n = this.nearest(540 * this.u);
      if (n) {
        ax = n.x - p.x;
        ay = n.y - p.y;
      } else if (Math.hypot(p.vx, p.vy) > 24 * this.u) {
        ax = p.vx;
        ay = p.vy;
      }
    }
    if (Math.hypot(ax, ay) > 2) p.aim = Math.atan2(ay, ax);
  }

  private fire() {
    const p = this.player;
    const u = this.u;
    const levels = p.multiLv >= 2 ? [-0.34, -0.17, 0, 0.17, 0.34] : p.multiLv === 1 ? [-0.2, 0, 0.2] : [0];
    const nose = 30 * u;
    const ox = p.x + Math.cos(p.aim) * nose;
    const oy = p.y + Math.sin(p.aim) * nose;
    const speed = 760 * u;
    for (const off of levels) {
      const a = p.aim + off;
      this.spawnBullet(ox, oy, Math.cos(a) * speed, Math.sin(a) * speed, true, 3.2 * u, 1, 1.15);
    }
    p.fireCd = p.multiLv > 0 ? 0.11 : 0.15;
    p.muzzle = 0.045;
    this.shake = Math.min(this.shake + 0.6, 4);
    for (let i = 0; i < 4; i++) {
      const a = p.aim + (Math.random() - 0.5) * 0.7;
      const sp = (80 + Math.random() * 160) * u;
      this.spawnParticle(ox, oy, Math.cos(a) * sp, Math.sin(a) * sp, 0.12 + Math.random() * 0.08, 2.2 * u, 0);
    }
    this.audio.shoot();
  }

  private thrust(dt: number) {
    const p = this.player;
    const rate = Math.hypot(p.vx, p.vy) > 30 ? 46 : 18;
    if (Math.random() > dt * rate) return;
    const a = p.aim + Math.PI + (Math.random() - 0.5) * 0.5;
    const nose = 20 * this.u;
    const sp = (30 + Math.random() * 70) * this.u;
    this.spawnParticle(
      p.x + Math.cos(a) * nose,
      p.y + Math.sin(a) * nose,
      Math.cos(a) * sp,
      Math.sin(a) * sp,
      0.22,
      2.4 * this.u,
      1,
    );
  }

  private stepBullets(dt: number) {
    for (const b of this.bullets) {
      if (!b.on) continue;
      b.life -= dt;
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      if (b.life <= 0 || b.x < -40 || b.y < -40 || b.x > this.w + 40 || b.y > this.h + 40) {
        b.on = false;
        continue;
      }
      if (b.friendly) {
        for (const e of this.enemies) {
          if (!e.on) continue;
          const dx = e.x - b.x;
          const dy = e.y - b.y;
          if (dx * dx + dy * dy <= (e.r + b.r) * (e.r + b.r)) {
            b.on = false;
            this.hurtEnemy(e, b.dmg, b.vx, b.vy);
            break;
          }
        }
      } else if (this.player.alive) {
        const dx = this.player.x - b.x;
        const dy = this.player.y - b.y;
        const rr = this.playerR() + b.r;
        if (dx * dx + dy * dy <= rr * rr) {
          b.on = false;
          this.hurtPlayer(-b.vx, -b.vy);
        }
      }
    }
  }

  private stepEnemies(dt: number) {
    const u = this.u;
    const p = this.player;
    const list = this.enemies;
    for (let i = 0; i < list.length; i++) {
      const e = list[i];
      if (!e.on) continue;
      const dx = p.x - e.x;
      const dy = p.y - e.y;
      const d = Math.hypot(dx, dy) || 1;
      const k = 1 - Math.exp(-2.6 * dt);
      if (d < 110 * u && e.kind !== "scout") {
        const px = -dy / d;
        const py = dx / d;
        const side = Math.sin(this.time * 1.3 + e.phase);
        e.vx += (px * side * e.speed - e.vx) * k;
        e.vy += (py * side * e.speed - e.vy) * k;
      } else {
        e.vx += ((dx / d) * e.speed - e.vx) * k;
        e.vy += ((dy / d) * e.speed - e.vy) * k;
      }
      e.x += e.vx * dt;
      e.y += e.vy * dt;
      e.aim = Math.atan2(dy, dx);
      if (e.flash > 0) e.flash -= dt;
      if (e.shoot > 0 && p.alive) {
        e.shootCd -= dt;
        if (e.shootCd <= 0 && d < 620 * u && e.x > -10 && e.y > -10 && e.x < this.w + 10 && e.y < this.h + 10) {
          this.enemyShoot(e);
          e.shootCd = e.shoot * (0.85 + Math.random() * 0.3);
        }
      }
      if (p.alive) {
        const hit = this.playerR() + e.r;
        if (d < hit) {
          const nx = (e.x - p.x) / d;
          const ny = (e.y - p.y) / d;
          e.x += nx * 10 * u;
          e.y += ny * 10 * u;
          e.vx = nx * 160 * u;
          e.vy = ny * 160 * u;
          if (p.invuln <= 0) this.hurtPlayer(nx, ny);
        }
      }
    }
    for (let i = 0; i < list.length; i++) {
      const a = list[i];
      if (!a.on) continue;
      for (let j = i + 1; j < list.length; j++) {
        const b = list[j];
        if (!b.on) continue;
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const d = Math.hypot(dx, dy) || 0.0001;
        const min = a.r + b.r + 10 * u;
        if (d < min) {
          const push = (min - d) * 0.5;
          const nx = dx / d;
          const ny = dy / d;
          a.x -= nx * push;
          a.y -= ny * push;
          b.x += nx * push;
          b.y += ny * push;
        }
      }
    }
  }

  private enemyShoot(e: Enemy) {
    const u = this.u;
    const speed = (200 + this.wave * 6) * u;
    const angles = e.kind === "heavy" ? [-0.28, 0, 0.28] : [0];
    for (const off of angles) {
      const a = e.aim + off;
      this.spawnBullet(
        e.x + Math.cos(a) * (e.r + 4),
        e.y + Math.sin(a) * (e.r + 4),
        Math.cos(a) * speed,
        Math.sin(a) * speed,
        false,
        (e.kind === "heavy" ? 5.2 : 4.2) * u,
        1,
        3.4,
      );
    }
  }

  private stepPickups(dt: number) {
    const p = this.player;
    const u = this.u;
    for (const k of this.pickups) {
      if (!k.on) continue;
      k.life -= dt;
      if (k.life <= 0) {
        k.on = false;
        continue;
      }
      const dx = p.x - k.x;
      const dy = p.y - k.y;
      const d = Math.hypot(dx, dy) || 1;
      if (d < 120 * u) {
        k.x += (dx / d) * 90 * u * dt;
        k.y += (dy / d) * 90 * u * dt;
      }
      if (p.alive && d < this.playerR() + 16 * u) {
        k.on = false;
        this.takePickup(k.kind);
      }
    }
  }

  private takePickup(kind: PickupKind) {
    const p = this.player;
    if (kind === "multi") {
      p.multiLv = Math.min(2, p.multiLv + 1);
      p.multiT = 11;
    } else if (kind === "shield") {
      p.shield = Math.min(3, p.shield + 1);
    } else {
      p.speedT = 9;
    }
    this.audio.pickup(kind === "shield" ? 0 : kind === "multi" ? 1 : 2);
    this.floater(p.x, p.y - 20 * this.u, kind === "multi" ? "Spread" : kind === "shield" ? "Shield" : "Speed");
    this.emit();
  }

  private stepWaves(dt: number) {
    let alive = 0;
    for (const e of this.enemies) if (e.on) alive++;
    if (this.clearDelay > 0) {
      this.clearDelay -= dt;
      if (this.clearDelay <= 0) {
        this.wave += 1;
        this.banner = `Wave ${this.wave}`;
        this.bannerT = 1.6;
        this.openWave();
        this.audio.wave();
        this.emit();
      }
      return;
    }
    if (this.toSpawn > 0) {
      this.spawnT -= dt;
      if (this.spawnT <= 0 && alive < 13) {
        this.spawnEnemy();
        this.toSpawn -= 1;
        this.spawnT = Math.max(0.28, 0.86 - this.wave * 0.045);
      }
      return;
    }
    if (alive === 0) {
      this.clearDelay = 1.45;
      if (this.phase === "playing") this.wavesCleared += 1;
      this.banner = "Lane clear";
      this.bannerT = 1.45;
      this.score += 140 * this.wave;
      this.audio.wave();
      this.floater(this.player.x, this.player.y - 36 * this.u, `+${140 * this.wave}`);
      this.emit();
    }
  }

  private spawnEnemy() {
    const e = this.takeEnemy();
    if (!e) return;
    const elite = this.wave % 3 === 0 && this.toSpawn <= 1;
    const kind = elite ? "heavy" : this.rollKind();
    const spec = STAT[kind];
    const waveGrow = 1 + (this.wave - 1) * 0.09;
    const edge = Math.floor(Math.random() * 4);
    const m = 36 * this.u;
    let x = Math.random() * this.w;
    let y = Math.random() * this.h;
    if (edge === 0) y = -m;
    else if (edge === 1) x = this.w + m;
    else if (edge === 2) y = this.h + m;
    else x = -m;
    e.on = true;
    e.kind = kind;
    e.x = x;
    e.y = y;
    e.vx = 0;
    e.vy = 0;
    e.maxHp = Math.max(1, Math.round(spec.hp * waveGrow * (elite ? 1.7 : 1)));
    e.hp = e.maxHp;
    e.r = spec.r * this.u * (elite ? 1.12 : 1);
    e.size = spec.size * this.u * (elite ? 1.12 : 1);
    e.speed = spec.speed * this.u * (1 + (this.wave - 1) * 0.03);
    e.aim = 0;
    e.shoot = spec.shoot;
    e.shootCd = 0.7 + Math.random() * 0.8;
    e.flash = 0;
    e.phase = Math.random() * Math.PI * 2;
    e.elite = elite;
    e.score = spec.score * (elite ? 2 : 1);
  }

  private rollKind(): Kind {
    const r = Math.random();
    if (this.wave <= 1) return "scout";
    if (this.wave === 2) return r < 0.68 ? "scout" : "raider";
    if (this.wave === 3) return r < 0.4 ? "scout" : r < 0.8 ? "raider" : "heavy";
    if (r < 0.26) return "scout";
    if (r < 0.68) return "raider";
    return "heavy";
  }

  private hurtEnemy(e: Enemy, dmg: number, vx: number, vy: number) {
    e.hp -= dmg;
    e.flash = 0.08;
    const sp = Math.hypot(vx, vy) || 1;
    e.vx += (vx / sp) * 70 * this.u;
    e.vy += (vy / sp) * 70 * this.u;
    if (e.hp <= 0) this.killEnemy(e);
    else this.audio.hit();
  }

  private killEnemy(e: Enemy) {
    e.on = false;
    if (this.comboT > 0) this.combo = Math.min(9, this.combo + 1);
    else this.combo = 1;
    this.comboT = 1.45;
    const gained = e.score * this.combo;
    this.score += gained;
    this.audio.explode();
    this.shake = Math.min(14, this.shake + (e.kind === "heavy" ? 7 : 3.5));
    this.hitStop = e.kind === "heavy" ? 0.04 : 0.02;
    this.burst(e.x, e.y, e.kind === "heavy" ? 22 : 12, e.kind === "scout" ? 0 : 2);
    this.floater(e.x, e.y, this.combo > 1 ? `+${gained}` : `+${e.score}`);
    const drop = e.elite || Math.random() < (e.kind === "heavy" ? 0.55 : e.kind === "raider" ? 0.24 : 0.14);
    if (drop) this.spawnPickup(e.x, e.y);
  }

  private hurtPlayer(nx: number, ny: number) {
    const p = this.player;
    if (!p.alive || p.invuln > 0) return;
    const n = Math.hypot(nx, ny) || 1;
    p.vx = -(nx / n) * 240 * this.u;
    p.vy = -(ny / n) * 240 * this.u;
    this.burst(p.x, p.y, 10, 2);
    if (p.shield > 0) {
      p.shield -= 1;
      p.invuln = 0.45;
      this.shake = Math.min(16, this.shake + 6);
      this.audio.hit();
      this.emit();
      return;
    }
    p.lives -= 1;
    p.invuln = 1.55;
    this.shake = Math.min(18, this.shake + 12);
    this.hitStop = 0.06;
    this.audio.hurt();
    if (p.lives <= 0) {
      p.alive = false;
      p.lives = 0;
      this.phase = "over";
      this.finishedAt = Date.now();
      this.qualifiesNow = qualifies(this.score, this.scores, this.wave, this.finishedAt);
      this.banner = "";
      this.bannerT = 0;
      this.audio.explode();
      this.burst(p.x, p.y, 28, 0);
    }
    this.emit();
  }

  private playerR() {
    return 14 * this.u;
  }

  private nearest(maxDist: number) {
    let best: Enemy | null = null;
    let bestD = maxDist * maxDist;
    const p = this.player;
    for (const e of this.enemies) {
      if (!e.on) continue;
      const dx = e.x - p.x;
      const dy = e.y - p.y;
      const d = dx * dx + dy * dy;
      if (d < bestD) {
        bestD = d;
        best = e;
      }
    }
    return best;
  }

  private spawnBullet(
    x: number, y: number, vx: number, vy: number, friendly: boolean, r: number, dmg: number, life: number,
  ) {
    const n = this.bullets.length;
    for (let i = 0; i < n; i++) {
      const b = this.bullets[(this.bCursor + i) % n];
      if (!b.on) {
        this.bCursor = (this.bCursor + i + 1) % n;
        b.on = true;
        b.x = x;
        b.y = y;
        b.vx = vx;
        b.vy = vy;
        b.r = r;
        b.friendly = friendly;
        b.dmg = dmg;
        b.life = life;
        return;
      }
    }
  }

  private takeEnemy() {
    const n = this.enemies.length;
    for (let i = 0; i < n; i++) {
      const e = this.enemies[(this.eCursor + i) % n];
      if (!e.on) {
        this.eCursor = (this.eCursor + i + 1) % n;
        return e;
      }
    }
    return null;
  }

  private spawnPickup(x: number, y: number) {
    const kinds: PickupKind[] = ["multi", "shield", "speed"];
    const kind = kinds[Math.floor(Math.random() * kinds.length)];
    const n = this.pickups.length;
    for (let i = 0; i < n; i++) {
      const k = this.pickups[(this.kCursor + i) % n];
      if (!k.on) {
        this.kCursor = (this.kCursor + i + 1) % n;
        k.on = true;
        k.kind = kind;
        k.x = x;
        k.y = y;
        k.life = 12;
        k.phase = Math.random() * 6;
        return;
      }
    }
  }

  private spawnParticle(
    x: number, y: number, vx: number, vy: number, life: number, size: number, tone: number,
  ) {
    const n = this.particles.length;
    for (let i = 0; i < n; i++) {
      const p = this.particles[(this.pCursor + i) % n];
      if (!p.on) {
        this.pCursor = (this.pCursor + i + 1) % n;
        p.on = true;
        p.x = x;
        p.y = y;
        p.vx = vx;
        p.vy = vy;
        p.life = life;
        p.max = life;
        p.size = size;
        p.tone = tone;
        return;
      }
    }
  }

  private burst(x: number, y: number, count: number, tone: number) {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = (40 + Math.random() * 180) * this.u;
      this.spawnParticle(x, y, Math.cos(a) * sp, Math.sin(a) * sp, 0.25 + Math.random() * 0.35, (1.5 + Math.random() * 3) * this.u, tone);
    }
  }

  private floater(x: number, y: number, text: string) {
    const n = this.floaters.length;
    for (let i = 0; i < n; i++) {
      const f = this.floaters[(this.fCursor + i) % n];
      if (!f.on) {
        this.fCursor = (this.fCursor + i + 1) % n;
        f.on = true;
        f.x = x;
        f.y = y;
        f.text = text;
        f.life = 0.7;
        return;
      }
    }
  }

  private decay(dt: number) {
    for (const p of this.particles) {
      if (!p.on) continue;
      p.life -= dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= Math.exp(-1.4 * dt);
      p.vy *= Math.exp(-1.4 * dt);
      if (p.life <= 0) p.on = false;
    }
    for (const f of this.floaters) {
      if (!f.on) continue;
      f.life -= dt;
      f.y -= 28 * this.u * dt;
      if (f.life <= 0) f.on = false;
    }
  }

  private driftStars(dt: number, parallax: boolean) {
    const par = [0.05, 0.12, 0.22];
    const drift = [14, 28, 48];
    for (const s of this.stars) {
      if (parallax) {
        s.x -= this.player.vx * par[s.z] * dt;
        s.y -= this.player.vy * par[s.z] * dt;
      }
      s.y += drift[s.z] * this.u * dt;
      if (s.y > this.h + 4) s.y = -4;
      if (s.y < -4) s.y = this.h + 4;
      if (s.x > this.w + 4) s.x = -4;
      if (s.x < -4) s.x = this.w + 4;
    }
  }

  private render() {
    const ctx = this.ctx;
    const { w, h } = this;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.fillStyle = "#07080b";
    ctx.fillRect(0, 0, w, h);
    const neb = ctx.createRadialGradient(w * 0.32, h * 0.4, 0, w * 0.32, h * 0.4, Math.max(w, h) * 0.72);
    neb.addColorStop(0, "rgba(26, 34, 44, 0.55)");
    neb.addColorStop(1, "rgba(7, 8, 11, 0)");
    ctx.fillStyle = neb;
    ctx.fillRect(0, 0, w, h);

    ctx.save();
    if (!this.reduced && this.shake > 0.35) {
      ctx.translate((Math.random() - 0.5) * this.shake, (Math.random() - 0.5) * this.shake);
    }
    for (const s of this.stars) {
      ctx.globalAlpha = s.a;
      ctx.fillStyle = "#f4f4f5";
      ctx.fillRect(s.x, s.y, s.s, s.s);
    }
    ctx.globalAlpha = 1;

    for (const k of this.pickups) if (k.on) this.drawPickup(k);
    for (const e of this.enemies) if (e.on) this.drawEnemy(e);
    this.drawBullets();
    for (const p of this.particles) if (p.on) this.drawParticle(p);
    if (this.phase === "title") this.drawTitleShip();
    else if (this.player.alive) this.drawPlayer();
    this.drawMuzzle();
    this.drawFloaters();
    ctx.restore();

    const vig = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.38, w / 2, h / 2, Math.max(w, h) * 0.72);
    vig.addColorStop(0, "rgba(0,0,0,0)");
    vig.addColorStop(1, "rgba(0,0,0,0.42)");
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, w, h);
  }

  private drawTitleShip() {
    const bob = this.reduced ? 0 : Math.sin(this.time * 1.4) * 6 * this.u;
    this.drawSprite("player", this.w * 0.5, this.h * 0.78 + bob, -Math.PI / 2, 64 * this.u, 1);
  }

  private drawPlayer() {
    const p = this.player;
    const blink = p.invuln > 0 && Math.floor(this.time * 16) % 2 === 0;
    const alpha = blink ? 0.35 : 1;
    this.drawSprite("player", p.x, p.y, p.aim, 58 * this.u, alpha);
    if (p.shield > 0) {
      const ctx = this.ctx;
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.strokeStyle = `rgba(213, 221, 230, ${0.45 + 0.2 * Math.sin(this.time * 5)})`;
      ctx.lineWidth = 2;
      ctx.beginPath();
      const rad = this.playerR() + 12 * this.u;
      ctx.arc(0, 0, rad, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
  }

  private drawEnemy(e: Enemy) {
    const img = e.kind;
    this.drawSprite(img, e.x, e.y, e.aim, e.size, 1, e.flash > 0);
    if (e.maxHp > 1) {
      const ctx = this.ctx;
      const w = 28 * this.u;
      const h = 3;
      const t = Math.max(0, e.hp / e.maxHp);
      ctx.fillStyle = "rgba(244,244,245,0.2)";
      ctx.fillRect(e.x - w / 2, e.y - e.size * 0.52, w, h);
      ctx.fillStyle = e.elite ? "#e7e4df" : "#c5ced6";
      ctx.fillRect(e.x - w / 2, e.y - e.size * 0.52, w * t, h);
    }
  }

  private drawPickup(k: Pickup) {
    const bob = Math.sin(this.time * 3 + k.phase) * 4 * this.u;
    const y = k.y + bob;
    const ctx = this.ctx;
    ctx.save();
    ctx.globalAlpha = 0.35;
    ctx.fillStyle = "#d5dde6";
    ctx.beginPath();
    ctx.arc(k.x, y, 16 * this.u, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    this.drawSprite(
      k.kind,
      k.x,
      y,
      -Math.PI / 2,
      34 * this.u,
      k.life < 2.5 ? 0.45 + 0.55 * Math.abs(Math.sin(this.time * 8)) : 1,
    );
    ctx.font = `500 ${Math.max(11, Math.round(12 * this.u))}px Outfit, sans-serif`;
    ctx.textAlign = "center";
    ctx.fillStyle = "rgba(244,244,245,0.9)";
    ctx.fillText(k.kind === "multi" ? "Spread" : k.kind === "shield" ? "Shield" : "Speed", k.x, y + 28 * this.u);
  }

  private drawBullets() {
    const ctx = this.ctx;
    for (const b of this.bullets) {
      if (!b.on) continue;
      ctx.save();
      ctx.translate(b.x, b.y);
      const a = Math.atan2(b.vy, b.vx);
      ctx.rotate(a);
      if (b.friendly) {
        ctx.fillStyle = "#f7f8f8";
        ctx.fillRect(-7 * this.u, -1.4 * this.u, 14 * this.u, 2.8 * this.u);
      } else {
        ctx.fillStyle = "#d7a39a";
        ctx.beginPath();
        ctx.arc(0, 0, b.r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
  }

  private drawParticle(p: Particle) {
    const ctx = this.ctx;
    const t = Math.max(0, p.life / p.max);
    ctx.globalAlpha = t;
    ctx.fillStyle = p.tone === 2 ? "#d7b1aa" : p.tone === 1 ? "#c5d0da" : "#f4f4f5";
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.size * t, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;
  }

  private drawMuzzle() {
    const p = this.player;
    if (p.muzzle <= 0 || !p.alive || this.phase !== "playing") return;
    const u = this.u;
    const x = p.x + Math.cos(p.aim) * 32 * u;
    const y = p.y + Math.sin(p.aim) * 32 * u;
    const ctx = this.ctx;
    const g = ctx.createRadialGradient(x, y, 0, x, y, 18 * u);
    g.addColorStop(0, "rgba(255,255,255,0.95)");
    g.addColorStop(0.45, "rgba(214,224,232,0.45)");
    g.addColorStop(1, "rgba(214,224,232,0)");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, 18 * u, 0, Math.PI * 2);
    ctx.fill();
  }

  private drawFloaters() {
    const ctx = this.ctx;
    ctx.textAlign = "center";
    ctx.font = `500 ${Math.round(13 * this.u)}px Outfit, sans-serif`;
    for (const f of this.floaters) {
      if (!f.on) continue;
      ctx.globalAlpha = Math.max(0, f.life / 0.7);
      ctx.fillStyle = "#f4f4f5";
      ctx.fillText(f.text, f.x, f.y);
    }
    ctx.globalAlpha = 1;
  }

  private drawSprite(
    name: string, x: number, y: number, aim: number, size: number, alpha: number, flash = false,
  ) {
    const ctx = this.ctx;
    const img = this.images.get(name);
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(aim + Math.PI / 2);
    ctx.globalAlpha = alpha;
    if (img && img.complete && img.naturalWidth > 0) {
      if (flash) ctx.filter = "brightness(2.4)";
      ctx.drawImage(img, -size / 2, -size / 2, size, size);
    } else {
      ctx.fillStyle = "#d5dde6";
      ctx.beginPath();
      ctx.moveTo(0, -size * 0.45);
      ctx.lineTo(size * 0.32, size * 0.4);
      ctx.lineTo(-size * 0.32, size * 0.4);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }
}

