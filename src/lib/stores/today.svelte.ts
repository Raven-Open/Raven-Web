import {
	getToday,
	voteTestItem as apiVoteTestItem,
	undoNotATest as apiUndoNotATest,
	type TestSignalDto,
	type TodayResponse
} from '$lib/api/today';
import { studentVueStore } from '$lib/stores/studentvue.svelte';
import { classroomStore } from '$lib/stores/classroom.svelte';
import { uiStore } from '$lib/stores/ui.svelte';
import { errorMessage, redirectIfUnauthorized } from '$lib/auth/guard';
import { TrailingReloadQueue } from '$lib/components/today/loadQueue';

const TTL_MS = 60_000;

interface VoteSnapshot {
	data: TodayResponse | null;
	added: Set<string>;
	removed: Set<string>;
	signals: Record<string, TestSignalDto> | undefined;
	ids: string[] | undefined;
}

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
		for (const [id, signal] of Object.entries(this.data?.test_signals ?? {})) {
			if (signal.is_test) set.delete(id);
			else set.add(id);
		}
		for (const id of this.localNotATestAdded) set.add(id);
		for (const id of this.localNotATestRemoved) set.delete(id);
		return set;
	});

	/** Monotonic `startSeq` of the most recent Today load that succeeded. */
	lastCompletedStartSeq = $state(0);

	private queue = new TrailingReloadQueue<TodayResponse>();
	private epoch = 0;

	/** Monotonic sequence incremented whenever a Today request starts. */
	get loadSeq(): number {
		return this.queue.loadSeq;
	}

	/**
	 * Loads `/api/v1/today` with single-flight deduplication and a 60 s TTL unless `force` is true.
	 * When `force` arrives while a request is already in flight, queues one trailing reload so a
	 * forced reload never returns a response that started before the mutation (M4).
	 * Replies arriving after `reset()` are dropped so logout, 401 and account switches never leak.
	 */
	load(force = false, opts?: { reapply?: boolean }): Promise<TodayResponse | null> {
		return this.queue.run({
			force,
			reapply: opts?.reapply,
			canUseCache: () =>
				this.data && this.fetchedAt !== null && Date.now() - this.fetchedAt < TTL_MS
					? this.data
					: null,
			execute: ({ reapply, startSeq }) => {
				const callEpoch = this.epoch;
				this.loading = true;
				this.error = null;
				return getToday(undefined, reapply ? { reapply: true } : undefined)
					.then((res) => {
						if (this.epoch !== callEpoch) return null;
						this.data = res;
						this.error = null;
						this.fetchedAt = Date.now();
						if (startSeq > this.lastCompletedStartSeq) {
							this.lastCompletedStartSeq = startSeq;
						}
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
						}
					});
			}
		});
	}

	setSelectedDate(key: string | null): void {
		this.selectedDateKey = key;
	}

	/**
	 * Records the student's vote (`1` = test, `-1` = not a test) right away; rolls back to a clean
	 * snapshot and rethrows if the server refuses.
	 */
	async voteTest(itemId: string, vote: -1 | 1): Promise<void> {
		const snapshot = this.#snapshot();
		this.#applyVote(itemId, vote);
		try {
			await apiVoteTestItem(itemId, vote);
		} catch (err) {
			this.#restore(snapshot);
			uiStore.showStaleToast(
				vote === 1 ? "Couldn't mark this as a test." : "Couldn't remove the Test label."
			);
			throw err;
		}
	}

	/** Hides the Test label right away; rolls back and rethrows if the server refuses. */
	markNotATest(itemId: string): Promise<void> {
		return this.voteTest(itemId, -1);
	}

	/** Removes the student's own vote (back to the default label); rolls back if the server refuses. */
	async undoNotATest(itemId: string): Promise<void> {
		const snapshot = this.#snapshot();
		this.#clearVote(itemId);
		try {
			await apiUndoNotATest(itemId);
		} catch (err) {
			this.#restore(snapshot);
			uiStore.showStaleToast("Couldn't restore the Test label.");
			throw err;
		}
	}

	#snapshot(): VoteSnapshot {
		return {
			data: this.data,
			added: this.localNotATestAdded,
			removed: this.localNotATestRemoved,
			signals: this.data?.test_signals,
			ids: this.data?.not_a_test_ids
		};
	}

	#restore(s: VoteSnapshot): void {
		this.localNotATestAdded = s.added;
		this.localNotATestRemoved = s.removed;
		if (this.data && this.data === s.data) {
			this.data = { ...this.data, test_signals: s.signals, not_a_test_ids: s.ids };
		}
	}

	#applyVote(itemId: string, vote: -1 | 1): void {
		this.#applyNotATest(itemId, vote === -1);
		if (!this.data) return;
		const signals = { ...(this.data.test_signals ?? {}) };
		const prev = signals[itemId];
		if (prev) signals[itemId] = { ...prev, user_vote: vote, is_test: vote === 1 };
		const ids = new Set(this.data.not_a_test_ids ?? []);
		if (vote === -1) ids.add(itemId);
		else ids.delete(itemId);
		this.data = { ...this.data, test_signals: signals, not_a_test_ids: [...ids] };
	}

	#clearVote(itemId: string): void {
		this.#applyNotATest(itemId, false);
		if (!this.data) return;
		const signals = { ...(this.data.test_signals ?? {}) };
		const prev = signals[itemId];
		if (prev) signals[itemId] = { ...prev, user_vote: null, is_test: prev.base_is_test };
		const ids = (this.data.not_a_test_ids ?? []).filter((id) => id !== itemId);
		this.data = { ...this.data, test_signals: signals, not_a_test_ids: ids };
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
		this.queue.reset();
		this.data = null;
		this.loading = false;
		this.error = null;
		this.fetchedAt = null;
		this.lastCompletedStartSeq = 0;
		this.selectedDateKey = null;
		this.localNotATestAdded = new Set();
		this.localNotATestRemoved = new Set();
	}
}

export const todayStore = new TodayStore();
