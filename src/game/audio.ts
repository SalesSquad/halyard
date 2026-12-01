export class AudioBus {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private music: GainNode | null = null;
  private sfx: GainNode | null = null;
  private noise: AudioBuffer | null = null;
  private musicTimer = 0;
  private lastShoot = 0;
  muted = false;

  unlock() {
    const Ctx = window.AudioContext;
    if (!this.ctx) {
      this.ctx = new Ctx({ latencyHint: "interactive" });
      this.master = this.ctx.createGain();
      this.music = this.ctx.createGain();
      this.sfx = this.ctx.createGain();
      this.music.gain.value = 0.22;
      this.sfx.gain.value = 0.85;
      this.music.connect(this.master);
      this.sfx.connect(this.master);
      this.master.connect(this.ctx.destination);
      const samples = Math.floor(this.ctx.sampleRate * 0.25);
      this.noise = this.ctx.createBuffer(1, samples, this.ctx.sampleRate);
      const data = this.noise.getChannelData(0);
      for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
      this.applyMute(true);
    }
    if (this.ctx.state === "suspended") void this.ctx.resume();
  }

  resume() {
    if (this.ctx && this.ctx.state === "suspended") void this.ctx.resume();
  }

  setMuted(muted: boolean) {
    this.muted = muted;
    this.applyMute(false);
    try {
      localStorage.setItem("halyard-muted", muted ? "1" : "0");
    } catch {
      /* ignore */
    }
  }

  private applyMute(instant: boolean) {
    if (!this.master || !this.ctx) return;
    const v = this.muted ? 0 : 1;
    if (instant) this.master.gain.setValueAtTime(v, this.ctx.currentTime);
    else this.master.gain.setTargetAtTime(v, this.ctx.currentTime, 0.02);
  }

  private tone(
    bus: GainNode | null,
    freq: number,
    dur: number,
    type: OscillatorType,
    gain: number,
    slideTo?: number,
  ) {
    if (!this.ctx || !bus || this.muted) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(30, slideTo), t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain), t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(g);
    g.connect(bus);
    osc.start(t);
    osc.stop(t + dur + 0.02);
    osc.onended = () => {
      osc.disconnect();
      g.disconnect();
    };
  }

  private burst(dur: number, gain: number, freq: number) {
    if (!this.ctx || !this.sfx || !this.noise || this.muted) return;
    const t = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noise;
    const filter = this.ctx.createBiquadFilter();
    filter.type = "bandpass";
    filter.frequency.value = freq;
    filter.Q.value = 0.7;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(filter);
    filter.connect(g);
    g.connect(this.sfx);
    src.start(t);
    src.stop(t + dur);
    src.onended = () => {
      src.disconnect();
      filter.disconnect();
      g.disconnect();
    };
  }

  shoot() {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    if (now - this.lastShoot < 0.07) return;
    this.lastShoot = now;
    const j = 0.94 + Math.random() * 0.1;
    this.tone(this.sfx, 720 * j, 0.055, "square", 0.035);
    this.burst(0.035, 0.03, 1900);
  }

  hit() {
    this.burst(0.05, 0.06, 1400);
    this.tone(this.sfx, 210, 0.05, "triangle", 0.03);
  }

  explode() {
    this.burst(0.16, 0.1, 380);
    this.tone(this.sfx, 150, 0.22, "sine", 0.07, 42);
  }

  pickup(kind: number) {
    const base = 480 + kind * 90;
    this.tone(this.sfx, base, 0.07, "triangle", 0.05);
    this.tone(this.sfx, base * 1.5, 0.12, "sine", 0.04);
  }

  hurt() {
    this.burst(0.18, 0.12, 220);
    this.tone(this.sfx, 98, 0.24, "sawtooth", 0.04, 36);
  }

  wave() {
    this.tone(this.sfx, 392, 0.1, "sine", 0.035);
    this.tone(this.sfx, 523, 0.16, "sine", 0.03);
  }

  tickMusic(dt: number, active: boolean) {
    if (!this.ctx || !this.music || this.muted || !active) return;
    this.musicTimer -= dt;
    if (this.musicTimer > 0) return;
    this.musicTimer = 1.7;
    this.tone(this.music, 55, 0.42, "sine", 0.09);
    this.tone(this.music, 82.5, 0.28, "triangle", 0.03);
  }
}
