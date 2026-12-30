export type AlertPriority = "normal" | "urgent";

class OrderAlertAudioController {
  private ctx: AudioContext | null = null;
  private bgmGain: GainNode | null = null;
  private alertGain: GainNode | null = null;
  private queue: Array<{ priority: AlertPriority; count: number }> = [];
  private playing = false;
  private releaseTimer: number | null = null;

  private ensureContext(): AudioContext | null {
    if (typeof window === "undefined") return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
      this.bgmGain = this.ctx.createGain();
      this.alertGain = this.ctx.createGain();
      this.bgmGain.gain.value = 1;
      this.alertGain.gain.value = 1;
      this.bgmGain.connect(this.ctx.destination);
      this.alertGain.connect(this.ctx.destination);
    }
    if (this.ctx.state === "suspended") {
      void this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  public unlock(): void {
    this.ensureContext();
  }

  public attachBackgroundAudio(element: HTMLMediaElement): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.bgmGain) return;
    const source = ctx.createMediaElementSource(element);
    source.connect(this.bgmGain);
  }

  public enqueue(priority: AlertPriority = "urgent", count = 1): void {
    const safeCount = Math.max(1, Math.min(count, 5));
    if (priority === "urgent") {
      this.queue.unshift({ priority, count: safeCount });
    } else {
      this.queue.push({ priority, count: safeCount });
    }
    if (!this.playing) {
      void this.drainQueue();
    }
  }

  private duckBackground(ctx: AudioContext): void {
    if (!this.bgmGain) return;
    if (this.releaseTimer !== null) {
      window.clearTimeout(this.releaseTimer);
      this.releaseTimer = null;
    }
    const now = ctx.currentTime;
    this.bgmGain.gain.cancelScheduledValues(now);
    this.bgmGain.gain.setTargetAtTime(0.15, now, 0.04);
  }

  private restoreBackground(ctx: AudioContext): void {
    if (!this.bgmGain) return;
    this.releaseTimer = window.setTimeout(() => {
      if (!this.bgmGain) return;
      const now = ctx.currentTime;
      this.bgmGain.gain.cancelScheduledValues(now);
      this.bgmGain.gain.setTargetAtTime(1, now, 0.15);
    }, 350);
  }

  private playToneBurst(ctx: AudioContext, count: number): Promise<void> {
    return new Promise((resolve) => {
      if (!this.alertGain) {
        resolve();
        return;
      }
      const now = ctx.currentTime;
      const step = 0.28;

      for (let i = 0; i < count; i += 1) {
        const start = now + i * step;
        const osc = ctx.createOscillator();
        const env = ctx.createGain();

        osc.type = "triangle";
        osc.frequency.setValueAtTime(880, start);
        osc.frequency.setValueAtTime(1174.66, start + 0.09);

        env.gain.setValueAtTime(0.0001, start);
        env.gain.exponentialRampToValueAtTime(0.45, start + 0.02);
        env.gain.exponentialRampToValueAtTime(0.0001, start + 0.24);

        osc.connect(env);
        env.connect(this.alertGain);

        osc.start(start);
        osc.stop(start + 0.25);
      }

      window.setTimeout(resolve, count * step * 1000 + 80);
    });
  }

  private async drainQueue(): Promise<void> {
    this.playing = true;
    try {
      while (this.queue.length > 0) {
        const next = this.queue.shift();
        if (!next) break;
        const ctx = this.ensureContext();
        if (!ctx) break;
        this.duckBackground(ctx);
        await this.playToneBurst(ctx, next.count);
        this.restoreBackground(ctx);
      }
    } finally {
      this.playing = false;
    }
  }
}

export const orderAlertAudio = new OrderAlertAudioController();