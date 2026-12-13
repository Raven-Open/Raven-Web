import { getToday, type TodayResponse } from '$lib/api/today';
import { errorMessage, redirectIfUnauthorized } from '$lib/auth/guard';

const TTL_MS = 60_000;

class TodayStore {
	data = $state<TodayResponse | null>(null);
	loading = $state(false);
	error = $state<string | null>(null);
	fetchedAt = $state<number | null>(null);

	private inflight: Promise<TodayResponse | null> | null = null;
	private epoch = 0;

	/**
	 * Loads `/api/v1/today` with single-flight deduplication and a 60 s TTL unless `force` is true.
	 * Replies arriving after `reset()` are dropped so logout, 401 and account switches never leak.
	 */
	load(force = false): Promise<TodayResponse | null> {
		if (!force && this.data && this.fetchedAt !== null && Date.now() - this.fetchedAt < TTL_MS) {
			return Promise.resolve(this.data);
		}
		if (this.inflight) {
			return this.inflight;
		}
		const callEpoch = this.epoch;
		this.loading = true;
		this.error = null;
		const promise = getToday()
			.then((res) => {
				if (this.epoch !== callEpoch) return null;
				this.data = res;
				this.error = null;
				this.fetchedAt = Date.now();
				return res;
			})
			.catch(async (err) => {
				if (this.epoch !== callEpoch) return null;
				if (await redirectIfUnauthorized(err)) return null;
				this.error = errorMessage(err, "Couldn't load Today.");
				return null;
			})
			.finally(() => {
				if (this.epoch === callEpoch) {
					this.loading = false;
					this.inflight = null;
				}
			});
		this.inflight = promise;
		return promise;
	}

	/** Clears all cached Today/Due/FlexTime state and invalidates any in-flight request. */
	reset(): void {
		this.epoch += 1;
		this.data = null;
		this.loading = false;
		this.error = null;
		this.fetchedAt = null;
		this.inflight = null;
	}
}

export const todayStore = new TodayStore();
