// High fidelity Web Audio API sound synthesizer for chess sound effects

class ChessSoundSystem {
  private ctx: AudioContext | null = null;
  private soundEnabled: boolean = true;
  private volume: number = 0.7;
  private currentTheme: string = 'peshmerga';
  private lastMovedPiece: string = '';
  private lastMovedColor: string = '';

  constructor() {
    // AudioContext is initialized on first user gesture
  }

  private initCtx() {
    if (!this.ctx) {
      const AudioCtxClass = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AudioCtxClass) {
        this.ctx = new AudioCtxClass();
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  public setEnabled(enabled: boolean) {
    this.soundEnabled = enabled;
  }

  public setVolume(vol: number) {
    this.volume = Math.max(0, Math.min(1, vol));
  }
  
  public setTheme(theme: string) {
    this.currentTheme = theme;
  }
  
  /**
   * The shared audio context for other synthesizers (the chess event sounds), created on demand.
   * Browsers only let it start after a user gesture; until then it stays suspended and silent.
   */
  public getAudio(): { ctx: AudioContext; enabled: boolean; volume: number; theme: string } | null {
    if (!this.soundEnabled) return null;
    this.initCtx();
    if (!this.ctx) return null;
    return { ctx: this.ctx, enabled: this.soundEnabled, volume: this.volume, theme: this.currentTheme };
  }

  public isEnabled() {
    return this.soundEnabled;
  }

  public setLastMoveInfo(piece: string, color: string) {
    this.lastMovedPiece = piece;
    this.lastMovedColor = color;
  }

  // Voices. Everything is synthesized here, so there are no audio files to load or license.

  private noise: AudioBuffer | null = null;

  /** A short, decaying noise burst: the click of a wooden piece landing. */
  private noiseBurst(ctx: AudioContext): AudioBuffer {
    if (!this.noise) {
      const len = Math.floor(ctx.sampleRate * 0.08);
      const buf = ctx.createBuffer(1, len, ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i++) {
        data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 4);
      }
      this.noise = buf;
    }
    return this.noise;
  }

  /**
   * A struck piece of wood: a band-passed click, then a body of decaying partials.
   * Partials of a block are not harmonic, which is what makes it sound like wood and not a beep.
   */
  private woodVoice(when: number, pitch: number, level: number, decay: number, brightness = 2) {
    const ctx = this.ctx;
    if (!ctx) return;
    const out = ctx.createGain();
    out.gain.value = level * this.volume;
    out.connect(ctx.destination);

    const src = ctx.createBufferSource();
    src.buffer = this.noiseBurst(ctx);
    const band = ctx.createBiquadFilter();
    band.type = 'bandpass';
    band.frequency.value = pitch * brightness;
    band.Q.value = 1.4;
    src.connect(band);
    band.connect(out);
    src.start(when);

    [[1, 1], [2.76, 0.32], [5.4, 0.1]].forEach(([ratio, amp], i) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      const d = decay / (1 + i * 0.9);
      osc.type = 'sine';
      osc.frequency.value = pitch * ratio;
      g.gain.setValueAtTime(amp, when);
      g.gain.exponentialRampToValueAtTime(0.0005, when + d);
      osc.connect(g);
      g.connect(out);
      osc.start(when);
      osc.stop(when + d + 0.02);
    });
  }

  /** A struck metal or glass bar (marimba-like): a clear, short tone with a soft tail. */
  private bellVoice(when: number, pitch: number, level: number, decay: number) {
    const ctx = this.ctx;
    if (!ctx) return;
    const out = ctx.createGain();
    out.gain.value = level * this.volume;
    out.connect(ctx.destination);

    [[1, 1], [4.0, 0.16], [10.0, 0.04]].forEach(([ratio, amp], i) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      const d = decay / (1 + i * 1.5);
      osc.type = 'sine';
      osc.frequency.value = pitch * ratio;
      g.gain.setValueAtTime(0.0001, when);
      g.gain.linearRampToValueAtTime(amp, when + 0.004);
      g.gain.exponentialRampToValueAtTime(0.0005, when + d);
      osc.connect(g);
      g.connect(out);
      osc.start(when);
      osc.stop(when + d + 0.02);
    });
  }

  private playNotes(notes: number[], spacing: number, level: number, decay: number) {
    const ctx = this.ctx;
    if (!ctx) return;
    const now = ctx.currentTime;
    notes.forEach((pitch, i) => this.bellVoice(now + i * spacing, pitch, level, decay));
  }

  public playMove(piece?: string, color?: string) {
    if (piece && color) this.setLastMoveInfo(piece, color);

    if (!this.soundEnabled) return;
    this.initCtx();
    if (!this.ctx) return;

    if (this.currentTheme === 'one-piece') {
      this.playOnePieceMove();
      return;
    }

    try {
      this.woodVoice(this.ctx.currentTime, 520, 0.6, 0.12, 2.4);
    } catch {
      // Ignore audio failure
    }
  }

  private playOnePieceMove() {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    
    if (this.lastMovedColor === 'w') {
      // Corsair Seas: white
      if (this.lastMovedPiece === 'k' || this.lastMovedPiece === 'p') {
        // Rubber Stretch (boing!)
        try {
          const osc = this.ctx.createOscillator();
          const gain = this.ctx.createGain();
          osc.type = 'sine';
          osc.frequency.setValueAtTime(150, now);
          osc.frequency.linearRampToValueAtTime(300, now + 0.1);
          osc.frequency.exponentialRampToValueAtTime(100, now + 0.2);
          
          gain.gain.setValueAtTime(0, now);
          gain.gain.linearRampToValueAtTime(0.5 * this.volume, now + 0.05);
          gain.gain.exponentialRampToValueAtTime(0.01, now + 0.2);
          
          osc.connect(gain);
          gain.connect(this.ctx.destination);
          osc.start(now);
          osc.stop(now + 0.2);
        } catch {}
      } else {
        // Sword Slash (shing!)
        try {
          const osc = this.ctx.createOscillator();
          const gain = this.ctx.createGain();
          osc.type = 'triangle';
          osc.frequency.setValueAtTime(1200, now);
          osc.frequency.exponentialRampToValueAtTime(400, now + 0.1);
          
          gain.gain.setValueAtTime(0.4 * this.volume, now);
          gain.gain.exponentialRampToValueAtTime(0.01, now + 0.15);
          
          osc.connect(gain);
          gain.connect(this.ctx.destination);
          osc.start(now);
          osc.stop(now + 0.15);
        } catch {}
      }
    } else {
      // Corsair Seas: black, hiss and cannon
      try {
        const bufferSize = this.ctx.sampleRate * 0.1;
        const buffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
        const output = buffer.getChannelData(0);
        for (let i = 0; i < bufferSize; i++) {
          output[i] = Math.random() * 2 - 1;
        }

        const whiteNoise = this.ctx.createBufferSource();
        whiteNoise.buffer = buffer;

        const filter = this.ctx.createBiquadFilter();
        filter.type = 'lowpass';
        filter.frequency.setValueAtTime(1000, now);
        filter.frequency.exponentialRampToValueAtTime(100, now + 0.1);

        const noiseGain = this.ctx.createGain();
        noiseGain.gain.setValueAtTime(0.5 * this.volume, now);
        noiseGain.gain.exponentialRampToValueAtTime(0.01, now + 0.1);

        whiteNoise.connect(filter);
        filter.connect(noiseGain);
        noiseGain.connect(this.ctx.destination);

        whiteNoise.start(now);
        whiteNoise.stop(now + 0.1);
      } catch {}
    }
  }



  public playCapture(piece?: string, color?: string) {
    if (piece && color) this.setLastMoveInfo(piece, color);

    if (!this.soundEnabled) return;
    this.initCtx();
    if (!this.ctx) return;

    if (this.currentTheme === 'one-piece') {
      this.playOnePieceCapture();
      return;
    }

    try {
      const now = this.ctx.currentTime;
      // A heavier knock, with a lighter click just after: one piece lifted off another.
      this.woodVoice(now, 260, 0.8, 0.2, 1.6);
      this.woodVoice(now + 0.012, 700, 0.35, 0.06, 2.2);
    } catch {
      // Ignore audio failure
    }
  }

  private playOnePieceCapture() {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    
    // Impact sound (generic strong impact)
    try {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'square';
      osc.frequency.setValueAtTime(100, now);
      osc.frequency.exponentialRampToValueAtTime(40, now + 0.15);
      
      gain.gain.setValueAtTime(0.6 * this.volume, now);
      gain.gain.exponentialRampToValueAtTime(0.01, now + 0.15);
      
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + 0.15);

      // Play the move sound alongside it
      this.playOnePieceMove();
    } catch {}
  }



  public playCheck() {
    if (!this.soundEnabled) return;
    this.initCtx();
    if (!this.ctx) return;
    try {
      const now = this.ctx.currentTime;
      this.bellVoice(now, 880, 0.3, 0.6);
      this.bellVoice(now + 0.12, 1174.66, 0.26, 0.7);
    } catch {
      // Ignore audio failure
    }
  }

  public playCastle() {
    if (!this.soundEnabled) return;
    this.playMove();
    setTimeout(() => {
      this.playMove();
    }, 120);
  }



  public playVictory() {
    if (!this.soundEnabled) return;
    this.initCtx();
    if (!this.ctx) return;
    this.playNotes([523.25, 659.25, 783.99, 1046.5], 0.11, 0.3, 1.1);
  }

  public playDefeat() {
    if (!this.soundEnabled) return;
    this.initCtx();
    if (!this.ctx) return;
    this.playNotes([392.0, 311.13, 261.63], 0.22, 0.28, 1.2);
  }

  public playCorrect() {
    if (!this.soundEnabled) return;
    this.initCtx();
    if (!this.ctx) return;
    this.playNotes([659.25, 987.77], 0.09, 0.3, 0.7);
  }

  public playWrong() {
    if (!this.soundEnabled) return;
    this.initCtx();
    if (!this.ctx) return;
    try {
      this.woodVoice(this.ctx.currentTime, 170, 0.45, 0.14, 2);
    } catch {
      // Ignore audio failure
    }
  }

  public playNotification() {
    if (!this.soundEnabled) return;
    this.initCtx();
    if (!this.ctx) return;
    this.playNotes([1046.5], 0, 0.22, 0.6);
  }

  public playLowTime() {
    if (!this.soundEnabled) return;
    this.initCtx();
    if (!this.ctx) return;
    try {
      this.woodVoice(this.ctx.currentTime, 900, 0.35, 0.05, 1.8);
    } catch {
      // Ignore audio failure
    }
  }

  public playChat() {
    if (!this.soundEnabled) return;
    this.initCtx();
    if (!this.ctx) return;
    this.playNotes([1318.5], 0, 0.16, 0.4);
  }

  public playEmote() {
    if (!this.soundEnabled) return;
    this.initCtx();
    if (!this.ctx) return;
    this.playNotes([880, 1174.66], 0.07, 0.18, 0.45);
  }

  public playMatchFound() {
    if (!this.soundEnabled) return;
    this.initCtx();
    if (!this.ctx) return;
    this.playNotes([783.99, 987.77, 1174.66, 1567.98], 0.12, 0.26, 0.9);
  }

  public playRoomInvite() {
    if (!this.soundEnabled) return;
    this.initCtx();
    if (!this.ctx) return;
    this.playNotes([587.33, 880], 0.12, 0.26, 0.7);
  }

  public playCountdownTick(isFinal: boolean = false) {
    if (!this.soundEnabled) return;
    this.initCtx();
    if (!this.ctx) return;
    try {
      this.woodVoice(this.ctx.currentTime, isFinal ? 1000 : 800, isFinal ? 0.5 : 0.3, isFinal ? 0.12 : 0.06, 1.5);
    } catch {
      // Ignore audio failure
    }
  }
}

export const soundManager = new ChessSoundSystem();
