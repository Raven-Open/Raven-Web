/**
 * Pure helpers for ignoring due items and managing Classroom title-pattern ignore rules.
 * No `$lib` or Svelte imports so `node --test --experimental-strip-types` can run directly.
 */

export const IGNORED_OVERDUE_PREFIX = 'raven-ignored-overdue:v1:';
export const MIGRATE_LOCAL_BATCH_SIZE = 500;
export const REAPPLY_DEBOUNCE_MS = 150;

export type IgnoreModeLike = 'past_due' | 'always';

export function ignoredStorageKey(userId: string): string {
	return `${IGNORED_OVERDUE_PREFIX}${userId}`;
}

export interface IgnorableDueItemLike {
	bucket: string;
	sources: readonly string[];
	classroom_url?: string | null;
	is_missing?: boolean;
}

export interface IgnoreRuleLike {
	id: string;
	course_id: string;
	pattern_sig: string;
	display_label: string;
	mode: IgnoreModeLike;
}

export interface SuggestedPatternLike {
	course_id: string;
	class_name: string;
	pattern_sig: string;
	display_label: string;
	match_count: number;
	ungraded_count: number;
	suggested_mode: IgnoreModeLike;
	score: number;
	examples: readonly string[];
	active_rule_id?: string | null;
	active_mode?: IgnoreModeLike | null;
}

export interface PatternMatchHintLike {
	course_id: string;
	pattern_sig: string;
	display_label: string;
	match_count: number;
}

/**
 * True for overdue StudentVUE items that do not have a Classroom turn-in URL.
 */
export function isIgnorableOverdueSv(item: IgnorableDueItemLike): boolean {
	if (item.bucket !== 'overdue') return false;
	if (!item.sources.includes('sv')) return false;
	return !item.classroom_url?.trim();
}

/**
 * Manual Ignore eligibility:
 * - Any missing assignment (including StudentVUE Missing).
 * - Any Google Classroom item.
 * - Overdue StudentVUE items without a Classroom turn-in URL.
 * (Automatic Classroom pattern rules still never hide StudentVUE Missing.)
 */
export function isIgnorableDueItem(item: IgnorableDueItemLike): boolean {
	return item.is_missing === true || item.sources.includes('gc') || isIgnorableOverdueSv(item);
}

/** Extracts `course_id` from stable item IDs (`sv:<course>:<id>` or `gc:<course>:<id>`). */
export function inferCourseIdFromItemId(itemId: string): string {
	if (!itemId) return '';
	const parts = itemId.split(':');
	if (parts.length >= 3 && (parts[0] === 'sv' || parts[0] === 'gc')) {
		return parts[1] ?? '';
	}
	return '';
}

/** Stable lookup key for a `(course_id, pattern_sig)` pair. */
export function patternRuleKey(courseId: string, patternSig: string): string {
	return `${courseId}\0${patternSig}`;
}

export function findActiveRuleForPattern<
	T extends Pick<IgnoreRuleLike, 'course_id' | 'pattern_sig'>
>(patterns: readonly T[], courseId: string, patternSig: string): T | null {
	for (const pattern of patterns) {
		if (pattern.course_id === courseId && pattern.pattern_sig === patternSig) {
			return pattern;
		}
	}
	return null;
}

export function hasActiveRuleForPattern(
	patterns: readonly Pick<IgnoreRuleLike, 'course_id' | 'pattern_sig'>[],
	courseId: string,
	patternSig: string
): boolean {
	return findActiveRuleForPattern(patterns, courseId, patternSig) !== null;
}

/** Counts active rules, optionally scoped to one course. */
export function countActiveRules(
	patterns: readonly Pick<IgnoreRuleLike, 'course_id'>[],
	courseId?: string | null
): number {
	const scope = courseId?.trim() || '';
	if (!scope) return patterns.length;
	let count = 0;
	for (const p of patterns) {
		if (p.course_id === scope) count += 1;
	}
	return count;
}

/** Filters active rules (optionally scoped to one course) and sorts deterministically by label. */
export function filterActiveRules<T extends IgnoreRuleLike>(
	patterns: readonly T[],
	courseId?: string | null
): T[] {
	const scope = courseId?.trim() || '';
	const list = scope ? patterns.filter((p) => p.course_id === scope) : [...patterns];
	return list.sort((a, b) => {
		const labelCmp = a.display_label.localeCompare(b.display_label, undefined, {
			sensitivity: 'base'
		});
		if (labelCmp !== 0) return labelCmp;
		const courseCmp = a.course_id.localeCompare(b.course_id);
		if (courseCmp !== 0) return courseCmp;
		return a.pattern_sig.localeCompare(b.pattern_sig);
	});
}

/**
 * Filters suggested patterns (optionally scoped to one course), excludes patterns that already
 * have an active rule, and sorts by score descending, match count descending, then label.
 */
export function filterSuggestedPatterns<T extends SuggestedPatternLike>(
	suggestions: readonly T[],
	activePatterns: readonly Pick<IgnoreRuleLike, 'course_id' | 'pattern_sig'>[],
	courseId?: string | null
): T[] {
	const scope = courseId?.trim() || '';
	const activeKeys = new Set(
		activePatterns.map((p) => patternRuleKey(p.course_id, p.pattern_sig))
	);
	return suggestions
		.filter((s) => {
			if (scope && s.course_id !== scope) return false;
			if (activeKeys.has(patternRuleKey(s.course_id, s.pattern_sig))) return false;
			return true;
		})
		.sort((a, b) => {
			if (b.score !== a.score) return b.score - a.score;
			if (b.match_count !== a.match_count) return b.match_count - a.match_count;
			return a.display_label.localeCompare(b.display_label, undefined, { sensitivity: 'base' });
		});
}

/** Human-readable label for an ignore rule mode (sentence case, DESIGN.md §4). */
export function formatIgnoreModeLabel(mode: IgnoreModeLike): string {
	return mode === 'always' ? 'Always hide' : 'Ignore once past due';
}

/**
 * Concise, deadpan contextual toast copy for the Ignore toast when a mined pattern matches
 * (paired with both `"Ignore similar"` and `"Undo"` per DESIGN.md §9).
 */
export function formatIgnoreSimilarToast(hint: PatternMatchHintLike): {
	message: string;
	actionLabel: string;
} {
	const label = hint.display_label.trim() || 'similar items';
	const count = Number.isFinite(hint.match_count) ? Math.max(0, Math.floor(hint.match_count)) : 0;
	const message =
		count > 0
			? `Ignored. Matches "${label}" (${count} ${count === 1 ? 'item' : 'items'}).`
			: `Ignored. Matches "${label}".`;
	return {
		message,
		actionLabel: 'Ignore similar'
	};
}

/**
 * Resolves the `PUT /api/v1/due/overrides/{id}` payload for restoring an item (M1):
 * - When restoring an item hidden by a pattern rule (`ignored_by_pattern_id` set), look up the rule
 *   in `patterns` and send that rule's `course_id` and `pattern_sig` so `restored_users` counts.
 * - When undoing a manual ignore (no `ignored_by_pattern_id`), ALWAYS send `pattern_sig: null`.
 */
export function resolveRestoreOverridePayload(
	item: {
		course_id: string;
		pattern_sig?: string | null;
		ignored_by_pattern_id?: string | null;
	},
	patterns: readonly Pick<IgnoreRuleLike, 'id' | 'course_id' | 'pattern_sig'>[]
): { course_id: string; pattern_sig: string | null } {
	const patternId = item.ignored_by_pattern_id?.trim() || '';
	if (!patternId) {
		return { course_id: item.course_id, pattern_sig: null };
	}
	const rule = patterns.find((p) => p.id === patternId);
	if (rule) {
		return { course_id: rule.course_id, pattern_sig: rule.pattern_sig };
	}
	return {
		course_id: item.course_id,
		pattern_sig: item.pattern_sig ?? null
	};
}

/** Looks up the suggested rule mode for a `pattern_match` hint, falling back to `'past_due'` (N5). */
export function resolveSuggestedModeForHint(
	hint: Pick<PatternMatchHintLike, 'course_id' | 'pattern_sig'>,
	suggestions?:
		| readonly Pick<SuggestedPatternLike, 'course_id' | 'pattern_sig' | 'suggested_mode'>[]
		| null
): IgnoreModeLike {
	const match = suggestions?.find(
		(s) => s.course_id === hint.course_id && s.pattern_sig === hint.pattern_sig
	);
	return match?.suggested_mode ?? 'past_due';
}

export interface LinkedGcRef {
	gc_course_id: string;
	gc_coursework_id: string;
}

/** Returns the `sv:` id followed by any linked `gc:` ids for an assignment (N12). */
export function linkedDueItemIds(svItemId: string, links: readonly LinkedGcRef[]): string[] {
	const ids: string[] = [];
	if (svItemId) ids.push(svItemId);
	for (const link of links) {
		if (link.gc_course_id && link.gc_coursework_id) {
			const gcId = `gc:${link.gc_course_id}:${link.gc_coursework_id}`;
			if (!ids.includes(gcId)) ids.push(gcId);
		}
	}
	return ids;
}

/** Returns the first ignored id among `sv:` and any linked `gc:` ids, or `null` (N12). */
export function findIgnoredDueItemId(
	svItemId: string,
	links: readonly LinkedGcRef[],
	isIgnored: (id: string) => boolean
): string | null {
	for (const id of linkedDueItemIds(svItemId, links)) {
		if (isIgnored(id)) return id;
	}
	return null;
}

/** Splits an array into sequential chunks of at most `size` (default 500) for migration (N9). */
export function chunkIds<T>(items: readonly T[], size = MIGRATE_LOCAL_BATCH_SIZE): T[][] {
	if (items.length === 0) return [];
	const step =
		Number.isFinite(size) && size > 0 ? Math.floor(size) : MIGRATE_LOCAL_BATCH_SIZE;
	const chunks: T[][] = [];
	for (let i = 0; i < items.length; i += step) {
		chunks.push(items.slice(i, i + step));
	}
	return chunks;
}

/**
 * Tracks in-flight `temp:` pattern rule creates so removing one before its `PUT` resolves cancels
 * it and deletes the real server UUID once created instead of resurrecting the rule (N10).
 */
export interface TempRuleEntry {
	cancelled: boolean;
}

export class TempRuleCancelTracker {
	private pending = new Map<string, TempRuleEntry>();

	begin(tempId: string): TempRuleEntry {
		const entry: TempRuleEntry = { cancelled: false };
		this.pending.set(tempId, entry);
		return entry;
	}

	/** Marks an in-flight `temp:` create cancelled. Returns true if one was active. */
	cancel(tempId: string): boolean {
		const entry = this.pending.get(tempId);
		if (!entry) return false;
		entry.cancelled = true;
		this.pending.delete(tempId);
		return true;
	}

	/**
	 * Finalizes an in-flight `temp:` create. Returns `'delete_created'` when the rule was removed
	 * while in flight and no newer create for the same `tempId` superseded it.
	 */
	finish(
		tempId: string,
		entry: TempRuleEntry
	): 'keep' | 'delete_created' | 'superseded' {
		const current = this.pending.get(tempId);
		if (current === entry) {
			this.pending.delete(tempId);
			return entry.cancelled ? 'delete_created' : 'keep';
		}
		if (entry.cancelled) {
			// A newer create for the same (course, pattern) is active; leave the server row alone.
			return current ? 'superseded' : 'delete_created';
		}
		return current ? 'superseded' : 'keep';
	}

	has(tempId: string): boolean {
		return this.pending.has(tempId);
	}

	clear(): void {
		this.pending.clear();
	}
}

export interface PendingOverrideMutation<TOverride extends { item_id: string }> {
	version: number;
	override: TOverride;
	settled: boolean;
}

export type PendingPatternMutation<TPattern extends Pick<IgnoreRuleLike, 'id' | 'course_id' | 'pattern_sig'>> =
	| { version: number; action: 'upsert'; pattern: TPattern; settled: boolean }
	| { version: number; action: 'delete'; id: string; settled: boolean };

/**
 * Merges a server `GET /due/ignore-patterns` snapshot with local optimistic mutations that are
 * still in flight or completed after the GET started, so a slow initial load never reverts newer
 * user actions (N11).
 */
export function mergeServerIgnoreState<
	TPattern extends Pick<IgnoreRuleLike, 'id' | 'course_id' | 'pattern_sig'>,
	TOverride extends { item_id: string }
>(
	server: { patterns: readonly TPattern[]; overrides: readonly TOverride[] },
	reqVersion: number,
	overrideMutations: ReadonlyMap<string, PendingOverrideMutation<TOverride>>,
	patternMutations: ReadonlyMap<string, PendingPatternMutation<TPattern>>
): { patterns: TPattern[]; overrides: Map<string, TOverride> } {
	const overrides = new Map<string, TOverride>();
	for (const ov of server.overrides) {
		overrides.set(ov.item_id, ov);
	}
	for (const [itemId, mut] of overrideMutations) {
		if (!mut.settled || mut.version > reqVersion) {
			overrides.set(itemId, mut.override);
		}
	}

	const patternsByKey = new Map<string, TPattern>();
	for (const p of server.patterns) {
		patternsByKey.set(patternRuleKey(p.course_id, p.pattern_sig), p);
	}
	for (const [key, mut] of patternMutations) {
		if (mut.settled && mut.version <= reqVersion) continue;
		if (mut.action === 'upsert') {
			patternsByKey.set(key, mut.pattern);
		} else {
			patternsByKey.delete(key);
			for (const [k, existing] of patternsByKey) {
				if (existing.id === mut.id) patternsByKey.delete(k);
			}
		}
	}

	return {
		patterns: [...patternsByKey.values()],
		overrides
	};
}

/** Drops pending restores whose required Today `loadSeq` has been superseded by `completedStartSeq` (M4). */
export function prunePendingRestores(
	pending: ReadonlyMap<string, number>,
	completedStartSeq: number
): Map<string, number> {
	let changed = false;
	const next = new Map<string, number>();
	for (const [id, afterSeq] of pending) {
		if (completedStartSeq > afterSeq) {
			changed = true;
			continue;
		}
		next.set(id, afterSeq);
	}
	return changed ? next : (pending as Map<string, number>);
}

/** Simple cancellable debounce helper with injectable timers for unit tests (M3). */
export function createDebouncedScheduler(
	delayMs: number,
	callback: () => void,
	timers: {
		setTimeout: (fn: () => void, ms: number) => ReturnType<typeof setTimeout>;
		clearTimeout: (handle: ReturnType<typeof setTimeout>) => void;
	} = { setTimeout, clearTimeout }
): { schedule: () => void; cancel: () => void; pending: () => boolean } {
	let handle: ReturnType<typeof setTimeout> | null = null;
	return {
		schedule() {
			if (handle !== null) timers.clearTimeout(handle);
			handle = timers.setTimeout(() => {
				handle = null;
				callback();
			}, delayMs);
		},
		cancel() {
			if (handle !== null) {
				timers.clearTimeout(handle);
				handle = null;
			}
		},
		pending() {
			return handle !== null;
		}
	};
}

function defaultStorage(): Storage | null {
	try {
		return typeof localStorage === 'undefined' ? null : localStorage;
	} catch {
		return null;
	}
}

export function readIgnoredIds(userId: string, storage?: Storage | null): Set<string> {
	const store = storage === undefined ? defaultStorage() : storage;
	if (!store || !userId) return new Set();
	try {
		const raw = store.getItem(ignoredStorageKey(userId));
		if (!raw) return new Set();
		const parsed: unknown = JSON.parse(raw);
		if (!Array.isArray(parsed)) return new Set();
		const ids = new Set<string>();
		for (const entry of parsed) {
			if (typeof entry === 'string' && entry.length > 0) {
				ids.add(entry);
			}
		}
		return ids;
	} catch {
		return new Set();
	}
}

export function writeIgnoredIds(
	userId: string,
	ids: Iterable<string>,
	storage?: Storage | null
): void {
	const store = storage === undefined ? defaultStorage() : storage;
	if (!store || !userId) return;
	const list = [...new Set(ids)].filter((id) => typeof id === 'string' && id.length > 0);
	try {
		if (list.length === 0) {
			store.removeItem(ignoredStorageKey(userId));
		} else {
			store.setItem(ignoredStorageKey(userId), JSON.stringify(list));
		}
	} catch {
		// Ignore quota or privacy-mode storage failures.
	}
}

export function clearAllIgnored(storage?: Storage | null): void {
	const store = storage === undefined ? defaultStorage() : storage;
	if (!store) return;
	try {
		const toRemove: string[] = [];
		for (let i = 0; i < store.length; i += 1) {
			const key = store.key(i);
			if (key && key.startsWith(IGNORED_OVERDUE_PREFIX)) {
				toRemove.push(key);
			}
		}
		for (const key of toRemove) {
			store.removeItem(key);
		}
	} catch {
		// Ignore storage access errors.
	}
}
