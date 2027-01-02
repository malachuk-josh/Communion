/*
 * How long a reply may take.
 *
 * The AI library's own time limit ends when a reply begins. One that began
 * and then went quiet was waited on until the host stopped the whole request
 * at five minutes, and everything he had said went with it. So two clocks
 * run here: one for silence, and one for the whole turn, set to go off while
 * there is still time to keep what there is.
 *
 * Silence does not always mean trouble. He thinks without sending anything,
 * and a devotional he is saving arrives in one piece when it is finished, so
 * how long is too long depends on what he was last doing.
 */

export type CutReason = "stopped" | "slow";

export type Doing = "starting" | "speaking" | "thinking" | "writing";

/** Silence allowed, by what he was doing; null leaves it to the whole turn's clock. */
const QUIET: Record<Doing, number | null> = {
  starting: 60_000,
  speaking: 45_000,
  thinking: 150_000,
  writing: null,
};

/** The whole turn: the host stops it at 300 seconds, and saving needs a little. */
const TURN_MS = 270_000;

export class ReplyClock {
  /** why it was stopped, once it has been */
  cut: CutReason | null = null;
  private stop = new AbortController();
  private quiet: ReturnType<typeof setTimeout> | null = null;
  private whole: ReturnType<typeof setTimeout>;
  private over = false;
  private doing: Doing = "starting";
  private limits: Record<Doing, number | null>;

  constructor(opts: { turnMs?: number; quiet?: Partial<Record<Doing, number | null>> } = {}) {
    this.limits = { ...QUIET, ...opts.quiet };
    this.whole = setTimeout(() => this.end("slow"), opts.turnMs ?? TURN_MS);
  }

  get signal(): AbortSignal {
    return this.stop.signal;
  }

  private end(why: CutReason) {
    if (this.cut) return;
    this.cut = why;
    this.stop.abort();
  }

  /** Something arrived: begin counting the silence again. */
  heard = (doing?: Doing) => {
    if (doing) this.doing = doing;
    this.rest();
    const limit = this.limits[this.doing];
    if (limit !== null && !this.cut && !this.over) this.quiet = setTimeout(() => this.end("stopped"), limit);
  };

  /** He is not the one being waited on. */
  rest = () => {
    if (this.quiet) clearTimeout(this.quiet);
    this.quiet = null;
  };

  done() {
    this.over = true;
    this.rest();
    clearTimeout(this.whole);
  }

  /** The library's fetch, with every byte that arrives counted as a sign of life. */
  fetch = async (url: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const res = await fetch(url, init);
    if (!res.ok || !res.body) return res;
    const heard = () => this.heard();
    return new Response(
      res.body.pipeThrough(
        new TransformStream<Uint8Array, Uint8Array>({
          transform(chunk, out) {
            heard();
            out.enqueue(chunk);
          },
        })
      ),
      { status: res.status, statusText: res.statusText, headers: res.headers }
    );
  };
}
