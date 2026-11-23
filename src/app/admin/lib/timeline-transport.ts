export type SeekOrigin = "user" | "clock";

export interface TimelineTransport {
  readonly currentTime: number;
  readonly duration: number;
  readonly isPlaying: boolean;

  seek(seconds: number, origin?: SeekOrigin): void;
  play(): void;
  pause(): void;

  onTimeUpdate(callback: (time: number) => void): () => void;
  onSeek(callback: (time: number, origin: SeekOrigin) => void): () => void;
  onFinish(callback: () => void): () => void;
}

export class FakeClockTransport implements TimelineTransport {
  #currentTime = 0;
  #duration: number;
  #isPlaying = false;

  #timeUpdateListeners = new Set<(time: number) => void>();
  #seekListeners = new Set<(time: number, origin: SeekOrigin) => void>();
  #finishListeners = new Set<() => void>();

  constructor(duration = 0) {
    this.#duration = duration;
  }

  get currentTime(): number {
    return this.#currentTime;
  }

  get duration(): number {
    return this.#duration;
  }

  set duration(value: number) {
    this.#duration = Math.max(0, value);
  }

  get isPlaying(): boolean {
    return this.#isPlaying;
  }

  seek(seconds: number, origin: SeekOrigin = "clock"): void {
    const clamped = Math.max(0, Math.min(this.#duration, seconds));
    this.#currentTime = clamped;

    for (const listener of this.#seekListeners) {
      listener(clamped, origin);
    }
    for (const listener of this.#timeUpdateListeners) {
      listener(clamped);
    }
  }

  play(): void {
    this.#isPlaying = true;
  }

  pause(): void {
    this.#isPlaying = false;
  }

  advance(seconds: number): void {
    if (!this.#isPlaying) return;
    const next = this.#currentTime + seconds;
    if (this.#duration > 0 && next >= this.#duration) {
      this.#currentTime = this.#duration;
      this.#isPlaying = false;
      for (const listener of this.#timeUpdateListeners) {
        listener(this.#duration);
      }
      for (const listener of this.#finishListeners) {
        listener();
      }
    } else {
      this.#currentTime = next;
      for (const listener of this.#timeUpdateListeners) {
        listener(next);
      }
    }
  }

  onTimeUpdate(callback: (time: number) => void): () => void {
    this.#timeUpdateListeners.add(callback);
    return () => {
      this.#timeUpdateListeners.delete(callback);
    };
  }

  onSeek(callback: (time: number, origin: SeekOrigin) => void): () => void {
    this.#seekListeners.add(callback);
    return () => {
      this.#seekListeners.delete(callback);
    };
  }

  onFinish(callback: () => void): () => void {
    this.#finishListeners.add(callback);
    return () => {
      this.#finishListeners.delete(callback);
    };
  }
}
