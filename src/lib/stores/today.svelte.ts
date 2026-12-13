import {
	getToday,
	markNotATest as apiMarkNotATest,
	undoNotATest as apiUndoNotATest,
	type TodayResponse
} from '$lib/api/today';
import { studentVueStore } from '$lib/stores/studentvue.svelte';
import { classroomStore } from '$lib/stores/classroom.svelte';
import { uiStore } from '$lib/stores/ui.svelte';
import { errorMessage, redirectIfUnauthorized } from '$lib/auth/guard';

const TTL_MS = 60_000;

class TodayStore {
	data = $state<TodayResponse | null>(null);
	loading = $state(false);
	error = $state<string | null>(null);
	fetchedAt = $state<number | null>(null);
	/** The day picked in Today's week strip (`YYYY-MM-DD`), or null for today. Survives navigation. */
	selectedDateKey = $state<string | null>(null);

	/** Optimistic local edits layered over the server's `not_a_test_ids`. */
	localNotATestAdded = $state<Set<string>>(new Set());
	localNotATestRemoved = $state<Set<string>>(new Set());

	/** Item ids whose Test label is hidden: server list plus optimistic edits. */
	notATestSet = $derived.by<ReadonlySet<string>>(() => {
		const set = new Set(this.data?.not_a_test_ids ?? []);
		for (const id of this.localNotATestAdded) set.add(id);
		for (const id of this.localNotATestRemoved) set.delete(id);
		return set;
	});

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
				if (this.data) {
					uiStore.showStaleToast("Couldn't refresh Today — showing saved copy.");
				}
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

	setSelectedDate(key: string | null): void {
		this.selectedDateKey = key;
	}

	/** Hides the Test label right away; rolls back and rethrows if the server refuses. */
	async markNotATest(itemId: string): Promise<void> {
		this.#applyNotATest(itemId, true);
		try {
			await apiMarkNotATest(itemId);
		} catch (err) {
			this.#applyNotATest(itemId, false);
			uiStore.showStaleToast("Couldn't remove the Test label.");
			throw err;
		}
	}

	/** Restores the Test label right away; rolls back and rethrows if the server refuses. */
	async undoNotATest(itemId: string): Promise<void> {
		this.#applyNotATest(itemId, false);
		try {
			await apiUndoNotATest(itemId);
		} catch (err) {
			this.#applyNotATest(itemId, true);
			uiStore.showStaleToast("Couldn't restore the Test label.");
			throw err;
		}
	}

	#applyNotATest(itemId: string, notATest: boolean): void {
		const added = new Set(this.localNotATestAdded);
		const removed = new Set(this.localNotATestRemoved);
		if (notATest) {
			added.add(itemId);
			removed.delete(itemId);
		} else {
			added.delete(itemId);
			removed.add(itemId);
		}
		this.localNotATestAdded = added;
		this.localNotATestRemoved = removed;
	}

	/** Today's sync button: StudentVUE, Classroom, then reload Today. */
	async fullSync(): Promise<void> {
		await Promise.allSettled([studentVueStore.manualSync(), classroomStore.manualSync()]);
		await this.load(true);
	}

	/** Clears all cached Today/Due/FlexTime state and invalidates any in-flight request. */
	reset(): void {
		this.epoch += 1;
		this.data = null;
		this.loading = false;
		this.error = null;
		this.fetchedAt = null;
		this.selectedDateKey = null;
		this.localNotATestAdded = new Set();
		this.localNotATestRemoved = new Set();
		this.inflight = null;
	}
}

export const todayStore = new TodayStore();
