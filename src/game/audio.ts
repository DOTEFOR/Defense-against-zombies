import { SimSoundEvent } from './simulation';

class TacticalAudioEngine {
  private ctx: AudioContext | null = null;
  private muted = false;
  private lastShotTime = 0;

  private ensureContext(): AudioContext | null {
    if (this.muted) return null;
    if (!this.ctx && typeof window !== 'undefined') {
      const AC =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (AC) {
        this.ctx = new AC();
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  public setMuted(m: boolean): void {
    this.muted = m;
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public playEvents(events: SimSoundEvent[]): void {
    if (this.muted || events.length === 0) return;
    // Cap simultaneous audio triggers per frame to avoid clipping
    let shotsThisFrame = 0;
    for (const ev of events) {
      if (ev.type === 'rifle' || ev.type === 'mg' || ev.type === 'gunship') {
        if (shotsThisFrame >= 2) continue;
        shotsThisFrame++;
      }
      this.playSingle(ev.type, ev.volume ?? 0.35);
    }
  }

  public playSingle(type: SimSoundEvent['type'], vol = 0.35): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    if (type === 'rifle' || type === 'mg' || type === 'gunship') {
      if (now - this.lastShotTime < 0.035) return;
      this.lastShotTime = now;
      const dur = type === 'gunship' ? 0.08 : 0.055;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const pitchVar = 0.92 + Math.random() * 0.16;
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime((type === 'gunship' ? 140 : 210) * pitchVar, now);
      osc.frequency.exponentialRampToValueAtTime(48, now + dur);
      gain.gain.setValueAtTime(vol * 0.22, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + dur);
      osc.connect(gain).connect(ctx.destination);
      osc.start(now);
      osc.stop(now + dur);
      return;
    }

    if (type === 'sniper') {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(480 * (0.95 + Math.random() * 0.1), now);
      osc.frequency.exponentialRampToValueAtTime(55, now + 0.14);
      gain.gain.setValueAtTime(vol * 0.35, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
      osc.connect(gain).connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.14);
      return;
    }

    if (type === 'mortar_fire') {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(160, now);
      osc.frequency.exponentialRampToValueAtTime(40, now + 0.2);
      gain.gain.setValueAtTime(vol * 0.3, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.2);
      osc.connect(gain).connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.2);
      return;
    }

    if (type === 'explosion') {
      // Filtered noise burst + sub thump
      const bufSize = Math.floor(ctx.sampleRate * 0.35);
      const buf = ctx.createBuffer(1, bufSize, ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < bufSize; i++) {
        data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (ctx.sampleRate * 0.11));
      }
      const noise = ctx.createBufferSource();
      noise.buffer = buf;
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(420, now);
      filter.frequency.exponentialRampToValueAtTime(90, now + 0.35);
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(vol * 0.45, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.35);
      noise.connect(filter).connect(gain).connect(ctx.destination);
      noise.start(now);
      return;
    }

    if (type === 'place' || type === 'upgrade' || type === 'evac') {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      const base = type === 'evac' ? 660 : type === 'upgrade' ? 520 : 380;
      osc.frequency.setValueAtTime(base, now);
      osc.frequency.exponentialRampToValueAtTime(base * 1.35, now + 0.09);
      gain.gain.setValueAtTime(0.14, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
      osc.connect(gain).connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.11);
      return;
    }

    if (type === 'wave_start' || type === 'victory' || type === 'defeat') {
      const notes =
        type === 'victory'
          ? [392, 493.88, 587.33, 783.99]
          : type === 'defeat'
            ? [311.13, 277.18, 220]
            : [220, 293.66];
      notes.forEach((freq, idx) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = type === 'wave_start' ? 'sawtooth' : 'triangle';
        const t = now + idx * 0.11;
        osc.frequency.setValueAtTime(freq, t);
        gain.gain.setValueAtTime(0.15, t);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.28);
        osc.connect(gain).connect(ctx.destination);
        osc.start(t);
        osc.stop(t + 0.28);
      });
    }
  }
}

export const audioEngine = new TacticalAudioEngine();
