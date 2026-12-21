/**
 * Single-flight loader with at most one queued trailing forced reload.
 * No `$lib` or Svelte imports so `node --test --experimental-strip-types` can run directly.
 */

export interface TrailingLoadRequest<T> {
	force?: boolean;
	reapply?: boolean;
	canUseCache?: () => T | null;
	execute: (opts: { reapply: boolean; startSeq: number; epoch: number }) => Promise<T | null>;
}

interface QueuedReload<T> {
	reapply: boolean;
	promise: Promise<T | null>;
	resolve: (value: T | null) => void;
}

export class TrailingReloadQueue<T> {
	/** Monotonic sequence incremented whenever a network request actually starts. */
	loadSeq = 0;
	/** The `startSeq` of the most recent request that completed successfully (returned non-null). */
	lastCompletedStartSeq = 0;

	private inflight: Promise<T | null> | null = null;
	private queued: QueuedReload<T> | null = null;
	private lastExecute: TrailingLoadRequest<T>['execute'] | null = null;
	private epoch = 0;

	get isInflight(): boolean {
		return this.inflight !== null;
	}

	get hasQueued(): boolean {
		return this.queued !== null;
	}

	get currentEpoch(): number {
		return this.epoch;
	}

	run(req: TrailingLoadRequest<T>): Promise<T | null> {
		const force = Boolean(req.force);
		const reapply = Boolean(req.reapply);

		if (!force && req.canUseCache) {
			const cached = req.canUseCache();
			if (cached !== null) return Promise.resolve(cached);
		}

		if (this.inflight) {
			if (!force) return this.inflight;
			this.lastExecute = req.execute;
			if (this.queued) {
				// Keep reapply only if ALL queued waiters asked for reapply; any full load promotes it.
				this.queued.reapply = this.queued.reapply && reapply;
				return this.queued.promise;
			}
			let resolveQueued!: (value: T | null) => void;
			const promise = new Promise<T | null>((resolve) => {
				resolveQueued = resolve;
			});
			this.queued = { reapply, promise, resolve: resolveQueued };
			return promise;
		}

		this.lastExecute = req.execute;
		return this.start(reapply, req.execute);
	}

	reset(): void {
		this.epoch += 1;
		this.lastCompletedStartSeq = 0;
		this.lastExecute = null;
		this.inflight = null;
		if (this.queued) {
			const q = this.queued;
			this.queued = null;
			q.resolve(null);
		}
	}

	private start(reapply: boolean, execute: TrailingLoadRequest<T>['execute']): Promise<T | null> {
		const startSeq = ++this.loadSeq;
		const callEpoch = this.epoch;
		const promise = execute({ reapply, startSeq, epoch: callEpoch })
			.then((res) => {
				if (this.epoch !== callEpoch) return null;
				if (res !== null && startSeq > this.lastCompletedStartSeq) {
					this.lastCompletedStartSeq = startSeq;
				}
				return res;
			})
			.catch(() => null)
			.finally(() => {
				if (this.epoch !== callEpoch) return;
				if (this.queued) {
					const next = this.queued;
					this.queued = null;
					const nextExecute = this.lastExecute ?? execute;
					const nextPromise = this.start(next.reapply, nextExecute);
					nextPromise.then(next.resolve, () => next.resolve(null));
				} else {
					this.inflight = null;
				}
			});
		this.inflight = promise;
		return promise;
	}
}
