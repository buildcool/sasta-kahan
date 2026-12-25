// Every wait in the app has an end. A promise that never settles (a shop that stops answering halfway,
// a phone service that hangs) must not leave a row "Searching…" for good.

/** Settles like `p`, or fails with "timeout" after `ms`. */
export function withLimit<T>(p: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('timeout')), ms);
    p.then(
      (v) => {
        clearTimeout(timer);
        resolve(v);
      },
      (e: unknown) => {
        clearTimeout(timer);
        reject(e instanceof Error ? e : new Error(String(e)));
      },
    );
  });
}

/** A time limit that can be paused: a shop waiting its turn for the hidden browser isn't being slow. */
export class Deadline {
  private timer?: ReturnType<typeof setTimeout>;
  private endsAt = 0;
  private left = 0;
  private fail!: (e: Error) => void;
  private readonly over = new Promise<never>((_, reject) => (this.fail = reject));

  constructor(ms: number) {
    this.over.catch(() => undefined); // nobody may be racing when it runs out
    this.start(ms);
  }

  private start(ms: number) {
    clearTimeout(this.timer);
    this.endsAt = Date.now() + ms;
    this.timer = setTimeout(() => this.fail(new Error('timeout')), ms);
  }

  pause() {
    clearTimeout(this.timer);
    this.left = Math.max(0, this.endsAt - Date.now());
  }

  /** Go on with the time that was left, or with a new limit. */
  resume(ms = this.left) {
    this.start(ms);
  }

  async race<T>(p: Promise<T>): Promise<T> {
    try {
      return await Promise.race([p, this.over]);
    } finally {
      clearTimeout(this.timer);
    }
  }
}
