import {
	deleteIgnorePattern,
	getIgnoreState,
	migrateLocalIgnored,
	saveIgnorePattern,
	setDueOverride,
	type DueIgnorePatternDto,
	type DueItemOverrideDto,
	type IgnorePatternMode,
	type IgnoreStateResponse
} from '$lib/api/ignores';
import { untrack } from 'svelte';
import { errorMessage } from '$lib/auth/guard';
import {
	chunkIds,
	clearAllIgnored,
	countActiveRules,
	createDebouncedScheduler,
	hasActiveRuleForPattern,
	inferCourseIdFromItemId,
	mergeServerIgnoreState,
	MIGRATE_LOCAL_BATCH_SIZE,
	patternRuleKey,
	prunePendingRestores,
	readIgnoredIds,
	REAPPLY_DEBOUNCE_MS,
	resolveRestoreOverridePayload,
	TempRuleCancelTracker,
	writeIgnoredIds,
	type PendingOverrideMutation,
	type PendingPatternMutation
} from '$lib/due/ignored';
import { classroomStore } from '$lib/stores/classroom.svelte';
import { todayStore } from '$lib/stores/today.svelte';
import { uiStore } from '$lib/stores/ui.svelte';

export interface IgnoreOpts {
	courseId?: string;
	patternSig?: string | null;
}

export interface RestoreOpts extends IgnoreOpts {
	ignoredByPatternId?: string | null;
}

type TrackedOverrideMutation = PendingOverrideMutation<DueItemOverrideDto> & { token: number };
type TrackedPatternMutation = PendingPatternMutation<DueIgnorePatternDto> & { token: number };

class IgnoredDueStore {
	patterns = $state<DueIgnorePatternDto[]>([]);
	overrides = $state<Map<string, DueItemOverrideDto>>(new Map());
	loaded = $state(false);
	loading = $state(false);
	/**
	 * Item ids optimistically restored while waiting for a Today load that **started after** the
	 * mutation completed (`item_id -> requiredAfterSeq`, `Infinity` while the `PUT` is in flight).
	 */
	#pendingRestores = $state<Map<string, number>>(new Map());

	/** Compatible view of manually ignored item ids (`state === -1`). */
	ids = $derived.by<Set<string>>(() => {
		const next = new Set<string>();
		for (const [id, ov] of this.overrides) {
			if (ov.state === -1) next.add(id);
		}
		return next;
	});

	#userId: string | null = null;
	#epoch = 0;
	#stateVersion = 0;
	#mutationSeq = 0;
	#activeStateLoads = 0;
	#overrideMutations = new Map<string, TrackedOverrideMutation>();
	#patternMutations = new Map<string, TrackedPatternMutation>();
	#tempRuleTracker = new TempRuleCancelTracker();
	#reapplyScheduler = createDebouncedScheduler(REAPPLY_DEBOUNCE_MS, () => {
		this.#flushReapplyToday();
	});

	/**
	 * Pages call this from `$effect`. Its reads of `loaded`/`loading` are untracked so a failed
	 * load (which resets `loading`) can't re-run the effect and retry in a tight loop.
	 */
	syncUser(userId: string | null): void {
		untrack(() => this.#syncUser(userId));
	}

	#syncUser(userId: string | null): void {
		if (!userId) {
			if (this.#userId !== null || this.loaded || this.loading) {
				this.#resetVolatileState();
				this.#userId = null;
				this.loaded = false;
				this.loading = false;
			}
			return;
		}
		if (userId === this.#userId && (this.loaded || this.loading)) return;

		const switched = userId !== this.#userId;
		this.#userId = userId;
		const callEpoch = switched ? ++this.#epoch : this.#epoch;
		if (switched) {
			this.#reapplyScheduler.cancel();
			this.patterns = [];
			this.overrides = new Map();
			this.#pendingRestores = new Map();
			this.#overrideMutations.clear();
			this.#patternMutations.clear();
			this.#tempRuleTracker.clear();
			this.#activeStateLoads = 0;
			this.loaded = false;
		}
		const loadEpoch = switched ? callEpoch : ++this.#epoch;
		this.loading = true;
		void this.#loadForUser(userId, loadEpoch);
	}

	async reload(): Promise<void> {
		if (!this.#userId) return;
		const userId = this.#userId;
		const callEpoch = ++this.#epoch;
		this.loading = true;
		await this.#loadForUser(userId, callEpoch);
	}

	async #loadForUser(userId: string, callEpoch: number): Promise<void> {
		const legacyIds = readIgnoredIds(userId);
		if (legacyIds.size > 0) {
			const allIds = [...legacyIds];
			const batches = chunkIds(allIds, MIGRATE_LOCAL_BATCH_SIZE);
			let migrated = 0;
			try {
				for (const batch of batches) {
					await migrateLocalIgnored(batch);
					if (this.#epoch !== callEpoch || this.#userId !== userId) return;
					migrated += batch.length;
					// Persist remaining IDs after each succeeded batch so a partial failure never drops them.
					writeIgnoredIds(userId, allIds.slice(migrated));
				}
			} catch {
				// Keep unmigrated IDs in localStorage so a later load retries migration.
			}
		}

		const reqVersion = this.#stateVersion;
		this.#activeStateLoads += 1;
		try {
			const res = await getIgnoreState();
			if (this.#epoch !== callEpoch || this.#userId !== userId) return;
			this.#applyState(res, reqVersion);
			this.loaded = true;
		} catch {
			// Leave loaded=false so subsequent visits retry cleanly.
		} finally {
			this.#activeStateLoads = Math.max(0, this.#activeStateLoads - 1);
			if (this.#activeStateLoads === 0) {
				this.#pruneSettledMutations();
			}
			if (this.#epoch === callEpoch && this.#userId === userId) {
				this.loading = false;
			}
		}
	}

	#applyState(res: IgnoreStateResponse, reqVersion: number): void {
		const merged = mergeServerIgnoreState(
			res,
			reqVersion,
			this.#overrideMutations,
			this.#patternMutations
		);
		this.patterns = merged.patterns;
		this.overrides = merged.overrides;
	}

	#beginOverrideMutation(itemId: string, override: DueItemOverrideDto): number {
		const token = ++this.#mutationSeq;
		const version = ++this.#stateVersion;
		this.#overrideMutations.set(itemId, { token, version, override, settled: false });
		return token;
	}

	#finishOverrideMutation(itemId: string, token: number, confirmed: DueItemOverrideDto): boolean {
		const current = this.#overrideMutations.get(itemId);
		if (!current || current.token !== token) return false;
		if (this.#activeStateLoads > 0) {
			this.#overrideMutations.set(itemId, {
				token,
				version: ++this.#stateVersion,
				override: confirmed,
				settled: true
			});
		} else {
			this.#overrideMutations.delete(itemId);
		}
		return true;
	}

	#dropOverrideMutation(itemId: string, token: number): boolean {
		const current = this.#overrideMutations.get(itemId);
		if (!current || current.token !== token) return false;
		this.#overrideMutations.delete(itemId);
		return true;
	}

	#beginPatternMutation(
		key: string,
		mutation:
			| { action: 'upsert'; pattern: DueIgnorePatternDto }
			| { action: 'delete'; id: string }
	): number {
		const token = ++this.#mutationSeq;
		const version = ++this.#stateVersion;
		this.#patternMutations.set(key, { ...mutation, token, version, settled: false });
		return token;
	}

	#finishPatternMutation(
		key: string,
		token: number,
		mutation:
			| { action: 'upsert'; pattern: DueIgnorePatternDto }
			| { action: 'delete'; id: string }
	): boolean {
		const current = this.#patternMutations.get(key);
		if (!current || current.token !== token) return false;
		if (this.#activeStateLoads > 0) {
			this.#patternMutations.set(key, {
				...mutation,
				token,
				version: ++this.#stateVersion,
				settled: true
			});
		} else {
			this.#patternMutations.delete(key);
		}
		return true;
	}

	#dropPatternMutation(key: string, token: number): boolean {
		const current = this.#patternMutations.get(key);
		if (!current || current.token !== token) return false;
		this.#patternMutations.delete(key);
		return true;
	}

	#pruneSettledMutations(): void {
		for (const [key, mut] of this.#overrideMutations) {
			if (mut.settled) this.#overrideMutations.delete(key);
		}
		for (const [key, mut] of this.#patternMutations) {
			if (mut.settled) this.#patternMutations.delete(key);
		}
	}

	#invalidateClasswork(...courseIds: (string | null | undefined)[]): void {
		const unique = new Set<string>();
		for (const id of courseIds) {
			const trimmed = id?.trim();
			if (trimmed) unique.add(trimmed);
		}
		if (unique.size === 0) {
			classroomStore.invalidateClasswork();
			return;
		}
		for (const id of unique) {
			classroomStore.invalidateClasswork(id);
		}
	}

	#scheduleReapplyToday(): void {
		this.#reapplyScheduler.schedule();
	}

	#flushReapplyToday(): void {
		if (typeof window === 'undefined' || !todayStore.data) {
			this.#prunePendingRestores(Number.POSITIVE_INFINITY);
			return;
		}
		const callEpoch = this.#epoch;
		void todayStore.load(true, { reapply: true }).finally(() => {
			if (this.#epoch !== callEpoch) return;
			this.#prunePendingRestores(todayStore.lastCompletedStartSeq);
		});
	}

	#setPendingRestore(id: string, afterSeq: number): void {
		if (this.#pendingRestores.get(id) === afterSeq) return;
		const next = new Map(this.#pendingRestores);
		next.set(id, afterSeq);
		this.#pendingRestores = next;
	}

	#dropPendingRestore(id: string): void {
		if (!this.#pendingRestores.has(id)) return;
		const next = new Map(this.#pendingRestores);
		next.delete(id);
		this.#pendingRestores = next;
	}

	#prunePendingRestores(completedStartSeq: number): void {
		const next = prunePendingRestores(this.#pendingRestores, completedStartSeq);
		if (next !== this.#pendingRestores) {
			this.#pendingRestores = next;
		}
	}

	#resetVolatileState(): void {
		this.#epoch += 1;
		this.#reapplyScheduler.cancel();
		this.patterns = [];
		this.overrides = new Map();
		this.#pendingRestores = new Map();
		this.#overrideMutations.clear();
		this.#patternMutations.clear();
		this.#tempRuleTracker.clear();
		this.#activeStateLoads = 0;
	}

	isIgnored(id: string): boolean {
		return this.overrides.get(id)?.state === -1;
	}

	/** True when an item has an explicit `state === 1` exception or is waiting for a fresher Today load. */
	isRestored(id: string): boolean {
		if (this.overrides.get(id)?.state === 1) return true;
		const afterSeq = this.#pendingRestores.get(id);
		return afterSeq !== undefined && todayStore.lastCompletedStartSeq <= afterSeq;
	}

	hasRuleForPattern(courseId: string, patternSig: string): boolean {
		return hasActiveRuleForPattern(this.patterns, courseId, patternSig);
	}

	activeRuleCount(courseId?: string | null): number {
		return countActiveRules(this.patterns, courseId);
	}

	/** Compatible helper for single-item ignore calls. */
	ignore(id: string, opts?: IgnoreOpts): Promise<boolean> {
		if (!id) return Promise.resolve(false);
		return this.ignoreItem({
			id,
			course_id: opts?.courseId ?? inferCourseIdFromItemId(id),
			pattern_sig: opts?.patternSig ?? null
		});
	}

	/** Compatible helper for single-item restore calls. */
	restore(id: string, opts?: RestoreOpts): Promise<boolean> {
		if (!id) return Promise.resolve(false);
		return this.restoreItem({
			id,
			course_id: opts?.courseId ?? inferCourseIdFromItemId(id),
			pattern_sig: opts?.patternSig ?? null,
			ignored_by_pattern_id: opts?.ignoredByPatternId ?? null
		});
	}

	async ignoreItem(item: {
		id: string;
		course_id: string;
		pattern_sig?: string | null;
	}): Promise<boolean> {
		if (!item.id) return false;
		const callEpoch = this.#epoch;
		const prev = this.overrides.get(item.id);
		const nowSec = Math.floor(Date.now() / 1000);
		const optimistic: DueItemOverrideDto = {
			item_id: item.id,
			course_id: item.course_id,
			pattern_sig: item.pattern_sig ?? null,
			state: -1,
			created_at: prev?.created_at ?? nowSec,
			updated_at: nowSec
		};

		const mutToken = this.#beginOverrideMutation(item.id, optimistic);
		this.#dropPendingRestore(item.id);
		const next = new Map(this.overrides);
		next.set(item.id, optimistic);
		this.overrides = next;

		try {
			const res = await setDueOverride(item.id, {
				course_id: item.course_id,
				pattern_sig: item.pattern_sig ?? null,
				state: -1
			});
			if (this.#epoch !== callEpoch) return false;
			if (this.#finishOverrideMutation(item.id, mutToken, res.override)) {
				const confirmed = new Map(this.overrides);
				confirmed.set(item.id, res.override);
				this.overrides = confirmed;
			}
			// M3: do NOT reload Today after a single manual ignore (already hidden optimistically).
			// M4: drop Classwork cache so badges don't stay stale.
			this.#invalidateClasswork(item.course_id, res.override.course_id);
			return true;
		} catch (err) {
			if (this.#epoch !== callEpoch) return false;
			if (this.#dropOverrideMutation(item.id, mutToken)) {
				const reverted = new Map(this.overrides);
				if (prev) reverted.set(item.id, prev);
				else reverted.delete(item.id);
				this.overrides = reverted;
			}
			uiStore.showToast({ message: errorMessage(err, "Couldn't ignore assignment. Try again.") });
			return false;
		}
	}

	async restoreItem(item: {
		id: string;
		course_id: string;
		pattern_sig?: string | null;
		ignored_by_pattern_id?: string | null;
	}): Promise<boolean> {
		if (!item.id) return false;
		const callEpoch = this.#epoch;
		const prev = this.overrides.get(item.id);
		// M1: look up rule's course_id & pattern_sig only when restoring an item hidden by a rule.
		const resolved = resolveRestoreOverridePayload(item, this.patterns);
		const nowSec = Math.floor(Date.now() / 1000);
		const optimistic: DueItemOverrideDto = {
			item_id: item.id,
			course_id: resolved.course_id,
			pattern_sig: resolved.pattern_sig,
			state: 1,
			created_at: prev?.created_at ?? nowSec,
			updated_at: nowSec
		};

		const mutToken = this.#beginOverrideMutation(item.id, optimistic);
		const next = new Map(this.overrides);
		next.set(item.id, optimistic);
		this.overrides = next;
		this.#setPendingRestore(item.id, Number.POSITIVE_INFINITY);

		try {
			// M1: ALWAYS send PUT state: 1 (never DELETE) so restore beats linked IDs, rules, and migrate-local.
			const res = await setDueOverride(item.id, {
				course_id: resolved.course_id,
				pattern_sig: resolved.pattern_sig,
				state: 1
			});
			if (this.#epoch !== callEpoch) return false;
			const isLatest = this.#finishOverrideMutation(item.id, mutToken, res.override);
			if (isLatest) {
				const confirmed = new Map(this.overrides);
				confirmed.set(item.id, res.override);
				this.overrides = confirmed;
				// M4: keep pending restore until a Today load that STARTED after this mutation finishes.
				this.#setPendingRestore(item.id, todayStore.loadSeq);
			}
			this.#invalidateClasswork(item.course_id, resolved.course_id, res.override.course_id);
			this.#scheduleReapplyToday();
			return true;
		} catch (err) {
			if (this.#epoch !== callEpoch) return false;
			if (this.#dropOverrideMutation(item.id, mutToken)) {
				this.#dropPendingRestore(item.id);
				const reverted = new Map(this.overrides);
				if (prev) reverted.set(item.id, prev);
				else reverted.delete(item.id);
				this.overrides = reverted;
			}
			uiStore.showToast({ message: errorMessage(err, "Couldn't restore assignment. Try again.") });
			return false;
		}
	}

	async savePatternRule(
		courseId: string,
		patternSig: string,
		mode: IgnorePatternMode,
		displayLabel?: string
	): Promise<DueIgnorePatternDto | null> {
		if (!courseId || !patternSig) return null;
		const callEpoch = this.#epoch;
		const key = patternRuleKey(courseId, patternSig);
		const prevRule =
			this.patterns.find((p) => p.course_id === courseId && p.pattern_sig === patternSig) ?? null;
		const nowSec = Math.floor(Date.now() / 1000);
		const tempId = `temp:${courseId}:${patternSig}`;
		const optimistic: DueIgnorePatternDto = prevRule
			? { ...prevRule, mode, updated_at: nowSec }
			: {
					id: tempId,
					course_id: courseId,
					pattern_sig: patternSig,
					miner_version: 0,
					display_label: displayLabel ?? 'Pattern rule',
					mode,
					created_at: nowSec,
					updated_at: nowSec
				};

		const tempEntry = prevRule ? null : this.#tempRuleTracker.begin(tempId);
		const mutToken = this.#beginPatternMutation(key, { action: 'upsert', pattern: optimistic });

		if (prevRule) {
			this.patterns = this.patterns.map((p) =>
				p.course_id === courseId && p.pattern_sig === patternSig ? optimistic : p
			);
		} else {
			this.patterns = [...this.patterns, optimistic];
		}

		try {
			const res = await saveIgnorePattern({
				course_id: courseId,
				pattern_sig: patternSig,
				mode
			});
			if (this.#epoch !== callEpoch) return null;
			const saved = res.pattern;

			if (tempEntry) {
				const status = this.#tempRuleTracker.finish(tempId, tempEntry);
				if (status === 'delete_created') {
					// N10: rule was removed while its create was in flight — delete the real server UUID.
					const delToken = this.#beginPatternMutation(key, { action: 'delete', id: saved.id });
					try {
						await deleteIgnorePattern(saved.id);
						if (this.#epoch !== callEpoch) return null;
						this.#finishPatternMutation(key, delToken, { action: 'delete', id: saved.id });
						this.#invalidateClasswork(courseId);
						this.#scheduleReapplyToday();
					} catch (delErr) {
						if (this.#epoch !== callEpoch) return null;
						if (this.#dropPatternMutation(key, delToken)) {
							if (!this.patterns.some((p) => p.id === saved.id)) {
								this.patterns = [...this.patterns, saved];
							}
						}
						uiStore.showToast({
							message: errorMessage(delErr, "Couldn't remove ignore rule. Try again.")
						});
					}
					return null;
				}
				if (status === 'superseded') {
					return saved;
				}
			}

			if (this.#finishPatternMutation(key, mutToken, { action: 'upsert', pattern: saved })) {
				const hasMatch = this.patterns.some(
					(p) => p.course_id === courseId && p.pattern_sig === patternSig
				);
				this.patterns = hasMatch
					? this.patterns.map((p) =>
							p.course_id === courseId && p.pattern_sig === patternSig ? saved : p
						)
					: [...this.patterns, saved];
			}
			this.#invalidateClasswork(courseId);
			this.#scheduleReapplyToday();
			return saved;
		} catch (err) {
			if (this.#epoch !== callEpoch) return null;
			if (tempEntry) {
				const status = this.#tempRuleTracker.finish(tempId, tempEntry);
				if (status === 'delete_created' || status === 'superseded' || tempEntry.cancelled) {
					return null;
				}
			}
			if (this.#dropPatternMutation(key, mutToken)) {
				if (prevRule) {
					this.patterns = this.patterns.map((p) =>
						p.course_id === courseId && p.pattern_sig === patternSig ? prevRule : p
					);
				} else {
					this.patterns = this.patterns.filter((p) => p.id !== tempId);
				}
			}
			uiStore.showToast({ message: errorMessage(err, "Couldn't save ignore rule. Try again.") });
			return null;
		}
	}

	async removePatternRule(id: string): Promise<boolean> {
		if (!id) return false;
		const callEpoch = this.#epoch;
		const prevRule = this.patterns.find((p) => p.id === id);
		if (!prevRule) return false;

		const key = patternRuleKey(prevRule.course_id, prevRule.pattern_sig);
		const mutToken = this.#beginPatternMutation(key, { action: 'delete', id });
		this.patterns = this.patterns.filter((p) => p.id !== id);

		if (id.startsWith('temp:')) {
			// N10: mark in-flight create cancelled; savePatternRule deletes the server UUID when it resolves.
			const hadInflight = this.#tempRuleTracker.cancel(id);
			if (!hadInflight) {
				this.#finishPatternMutation(key, mutToken, { action: 'delete', id });
			}
			return true;
		}

		try {
			await deleteIgnorePattern(id);
			if (this.#epoch !== callEpoch) return false;
			this.#finishPatternMutation(key, mutToken, { action: 'delete', id });
			this.#invalidateClasswork(prevRule.course_id);
			this.#scheduleReapplyToday();
			return true;
		} catch (err) {
			if (this.#epoch !== callEpoch) return false;
			if (this.#dropPatternMutation(key, mutToken)) {
				if (!this.patterns.some((p) => p.id === prevRule.id)) {
					this.patterns = [...this.patterns, prevRule];
				}
			}
			uiStore.showToast({ message: errorMessage(err, "Couldn't remove ignore rule. Try again.") });
			return false;
		}
	}

	reset(): void {
		this.#resetVolatileState();
		clearAllIgnored();
		this.#userId = null;
		this.loaded = false;
		this.loading = false;
	}
}

export const ignoredDueStore = new IgnoredDueStore();
