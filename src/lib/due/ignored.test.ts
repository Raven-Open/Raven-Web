import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import {
	chunkIds,
	clearAllIgnored,
	countActiveRules,
	createDebouncedScheduler,
	filterActiveRules,
	filterSuggestedPatterns,
	findActiveRuleForPattern,
	findIgnoredDueItemId,
	formatIgnoreModeLabel,
	formatIgnoreSimilarToast,
	hasActiveRuleForPattern,
	IGNORED_OVERDUE_PREFIX,
	ignoredStorageKey,
	inferCourseIdFromItemId,
	isIgnorableDueItem,
	isIgnorableOverdueSv,
	linkedDueItemIds,
	mergeServerIgnoreState,
	MIGRATE_LOCAL_BATCH_SIZE,
	patternRuleKey,
	prunePendingRestores,
	readIgnoredIds,
	resolveRestoreOverridePayload,
	resolveSuggestedModeForHint,
	TempRuleCancelTracker,
	writeIgnoredIds,
	type IgnoreRuleLike,
	type PendingOverrideMutation,
	type PendingPatternMutation,
	type SuggestedPatternLike
} from './ignored.ts';

function createMemoryStorage(): Storage {
	const data = new Map<string, string>();
	return {
		get length() {
			return data.size;
		},
		clear() {
			data.clear();
		},
		getItem(key: string) {
			return data.has(key) ? data.get(key)! : null;
		},
		key(index: number) {
			return [...data.keys()][index] ?? null;
		},
		removeItem(key: string) {
			data.delete(key);
		},
		setItem(key: string, value: string) {
			data.set(key, String(value));
		}
	};
}

describe('isIgnorableOverdueSv', () => {
	test('allows overdue StudentVUE items without a Classroom URL', () => {
		assert.equal(isIgnorableOverdueSv({ bucket: 'overdue', sources: ['sv'], classroom_url: null }), true);
		assert.equal(isIgnorableOverdueSv({ bucket: 'overdue', sources: ['sv'] }), true);
		assert.equal(isIgnorableOverdueSv({ bucket: 'overdue', sources: ['sv'], classroom_url: '   ' }), true);
		assert.equal(isIgnorableOverdueSv({ bucket: 'overdue', sources: ['sv', 'gc'], classroom_url: null }), true);
	});

	test('rejects items with a Classroom URL, non-SV items, or non-overdue items', () => {
		assert.equal(
			isIgnorableOverdueSv({
				bucket: 'overdue',
				sources: ['sv', 'gc'],
				classroom_url: 'https://classroom.google.com/c/1/a/2'
			}),
			false
		);
		assert.equal(isIgnorableOverdueSv({ bucket: 'overdue', sources: ['gc'], classroom_url: null }), false);
		assert.equal(isIgnorableOverdueSv({ bucket: 'today', sources: ['sv'], classroom_url: null }), false);
		assert.equal(isIgnorableOverdueSv({ bucket: 'tomorrow', sources: ['sv'], classroom_url: null }), false);
		assert.equal(isIgnorableOverdueSv({ bucket: 'later', sources: ['sv'], classroom_url: null }), false);
	});
});

describe('isIgnorableDueItem', () => {
	test('allows Classroom items across buckets when not explicitly missing in StudentVUE', () => {
		assert.equal(
			isIgnorableDueItem({
				bucket: 'overdue',
				sources: ['gc'],
				classroom_url: 'https://classroom.google.com/c/1/a/2',
				is_missing: false
			}),
			true
		);
		assert.equal(
			isIgnorableDueItem({
				bucket: 'today',
				sources: ['gc'],
				classroom_url: 'https://classroom.google.com/c/1/a/2'
			}),
			true
		);
		assert.equal(
			isIgnorableDueItem({
				bucket: 'later',
				sources: ['gc', 'sv'],
				classroom_url: 'https://classroom.google.com/c/1/a/2',
				is_missing: false
			}),
			true
		);
		assert.equal(
			isIgnorableDueItem({
				bucket: 'overdue',
				sources: ['gc'],
				is_missing: true
			}),
			true
		);
	});

	test('allows manually ignoring missing assignments including StudentVUE Missing', () => {
		assert.equal(
			isIgnorableDueItem({
				bucket: 'overdue',
				sources: ['sv'],
				classroom_url: null,
				is_missing: true
			}),
			true
		);
		assert.equal(
			isIgnorableDueItem({
				bucket: 'today',
				sources: ['sv'],
				classroom_url: 'https://classroom.google.com/c/1/a/2',
				is_missing: true
			}),
			true
		);
		assert.equal(
			isIgnorableDueItem({
				bucket: 'overdue',
				sources: ['sv', 'gc'],
				classroom_url: 'https://classroom.google.com/c/1/a/2',
				is_missing: true
			}),
			true
		);
		assert.equal(
			isIgnorableDueItem({
				bucket: 'today',
				sources: ['sv', 'gc'],
				is_missing: true
			}),
			true
		);
	});

	test('allows 7-14 day late items in Missing list including SV Missing for manual Ignore', () => {
		// GC-only item past 7 days moves to Missing list; still ignorable.
		assert.equal(
			isIgnorableDueItem({
				bucket: 'overdue',
				sources: ['gc'],
				classroom_url: 'https://classroom.google.com/c/1/a/99',
				is_missing: false
			}),
			true
		);
		// Linked item in Missing list where SV did NOT flag Missing -> ignorable.
		assert.equal(
			isIgnorableDueItem({
				bucket: 'overdue',
				sources: ['sv', 'gc'],
				classroom_url: 'https://classroom.google.com/c/1/a/99',
				is_missing: false
			}),
			true
		);
		// Linked item in Missing list where SV explicitly flagged Missing -> manually ignorable.
		assert.equal(
			isIgnorableDueItem({
				bucket: 'overdue',
				sources: ['sv', 'gc'],
				classroom_url: 'https://classroom.google.com/c/1/a/99',
				is_missing: true
			}),
			true
		);
	});

	test('falls back to overdue StudentVUE rule when Classroom source is absent', () => {
		assert.equal(isIgnorableDueItem({ bucket: 'overdue', sources: ['sv'], classroom_url: null }), true);
		assert.equal(isIgnorableDueItem({ bucket: 'today', sources: ['sv'], classroom_url: null }), false);
		assert.equal(
			isIgnorableDueItem({
				bucket: 'overdue',
				sources: ['sv'],
				classroom_url: 'https://classroom.google.com/c/1/a/2'
			}),
			false
		);
	});
});

describe('pattern rule and suggestion helpers', () => {
	const rules: IgnoreRuleLike[] = [
		{ id: 'r1', course_id: 'c1', pattern_sig: 'sig-b', display_label: 'Warmup *', mode: 'past_due' },
		{ id: 'r2', course_id: 'c2', pattern_sig: 'sig-a', display_label: 'Exit Ticket *', mode: 'always' },
		{ id: 'r3', course_id: 'c1', pattern_sig: 'sig-c', display_label: 'Agenda *', mode: 'always' }
	];

	const suggestions: SuggestedPatternLike[] = [
		{
			course_id: 'c1',
			class_name: 'AP Physics',
			pattern_sig: 'sig-b',
			display_label: 'Warmup *',
			match_count: 10,
			ungraded_count: 10,
			suggested_mode: 'always',
			score: 9,
			examples: ['Warmup 1', 'Warmup 2']
		},
		{
			course_id: 'c1',
			class_name: 'AP Physics',
			pattern_sig: 'sig-d',
			display_label: 'Lab Prep *',
			match_count: 5,
			ungraded_count: 4,
			suggested_mode: 'past_due',
			score: 5,
			examples: ['Lab Prep 1']
		},
		{
			course_id: 'c1',
			class_name: 'AP Physics',
			pattern_sig: 'sig-e',
			display_label: 'Reading Notes *',
			match_count: 7,
			ungraded_count: 7,
			suggested_mode: 'past_due',
			score: 8,
			examples: ['Reading Notes Ch 1', 'Reading Notes Ch 2']
		},
		{
			course_id: 'c2',
			class_name: 'AP Stats',
			pattern_sig: 'sig-f',
			display_label: 'Check-In *',
			match_count: 6,
			ungraded_count: 6,
			suggested_mode: 'always',
			score: 8,
			examples: ['Check-In 3']
		}
	];

	test('finds active rules and counts by optional course scope', () => {
		assert.equal(hasActiveRuleForPattern(rules, 'c1', 'sig-b'), true);
		assert.equal(hasActiveRuleForPattern(rules, 'c1', 'sig-a'), false);
		assert.equal(findActiveRuleForPattern(rules, 'c2', 'sig-a')?.id, 'r2');
		assert.equal(countActiveRules(rules), 3);
		assert.equal(countActiveRules(rules, 'c1'), 2);
		assert.equal(countActiveRules(rules, 'c9'), 0);
	});

	test('filterActiveRules scopes and sorts deterministically by label', () => {
		assert.deepEqual(
			filterActiveRules(rules).map((r) => r.id),
			['r3', 'r2', 'r1']
		);
		assert.deepEqual(
			filterActiveRules(rules, 'c1').map((r) => r.id),
			['r3', 'r1']
		);
	});

	test('filterSuggestedPatterns excludes active rules and sorts by score, count, label', () => {
		assert.deepEqual(
			filterSuggestedPatterns(suggestions, rules).map((s) => s.pattern_sig),
			['sig-e', 'sig-f', 'sig-d']
		);
		assert.deepEqual(
			filterSuggestedPatterns(suggestions, rules, 'c1').map((s) => s.pattern_sig),
			['sig-e', 'sig-d']
		);
		// Removing r1 brings sig-b back immediately.
		const withoutWarmup = rules.filter((r) => r.id !== 'r1');
		assert.deepEqual(
			filterSuggestedPatterns(suggestions, withoutWarmup, 'c1').map((s) => s.pattern_sig),
			['sig-b', 'sig-e', 'sig-d']
		);
	});

	test('formats modes and contextual Ignore similar toast copy', () => {
		assert.equal(formatIgnoreModeLabel('past_due'), 'Ignore once past due');
		assert.equal(formatIgnoreModeLabel('always'), 'Always hide');

		assert.deepEqual(
			formatIgnoreSimilarToast({
				course_id: 'c1',
				pattern_sig: 'sig-1',
				display_label: 'Warmup *',
				match_count: 6
			}),
			{
				message: 'Ignored. Matches "Warmup *" (6 items).',
				actionLabel: 'Ignore similar'
			}
		);
		assert.deepEqual(
			formatIgnoreSimilarToast({
				course_id: 'c1',
				pattern_sig: 'sig-1',
				display_label: 'Exit Ticket *',
				match_count: 1
			}),
			{
				message: 'Ignored. Matches "Exit Ticket *" (1 item).',
				actionLabel: 'Ignore similar'
			}
		);
		assert.deepEqual(
			formatIgnoreSimilarToast({
				course_id: 'c1',
				pattern_sig: 'sig-1',
				display_label: '   ',
				match_count: 0
			}),
			{
				message: 'Ignored. Matches "similar items".',
				actionLabel: 'Ignore similar'
			}
		);
	});

	test('infers course id from stable sv/gc item ids', () => {
		assert.equal(inferCourseIdFromItemId('sv:course-1:gb-9'), 'course-1');
		assert.equal(inferCourseIdFromItemId('gc:course-2:cw-4'), 'course-2');
		assert.equal(inferCourseIdFromItemId('other:x'), '');
		assert.equal(inferCourseIdFromItemId(''), '');
	});
});

describe('ignored storage helpers', () => {
	test('persists ignored ids per user and removes key when empty', () => {
		const storage = createMemoryStorage();
		writeIgnoredIds('user-a', ['sv:c1:1', 'sv:c1:2', 'sv:c1:1'], storage);
		writeIgnoredIds('user-b', ['sv:c2:9'], storage);

		assert.deepEqual([...readIgnoredIds('user-a', storage)], ['sv:c1:1', 'sv:c1:2']);
		assert.deepEqual([...readIgnoredIds('user-b', storage)], ['sv:c2:9']);

		writeIgnoredIds('user-a', [], storage);
		assert.equal(storage.getItem(ignoredStorageKey('user-a')), null);
		assert.deepEqual([...readIgnoredIds('user-a', storage)], []);
		assert.deepEqual([...readIgnoredIds('user-b', storage)], ['sv:c2:9']);
	});

	test('handles malformed or non-array stored values safely', () => {
		const storage = createMemoryStorage();
		storage.setItem(ignoredStorageKey('user-a'), '{not json');
		assert.deepEqual([...readIgnoredIds('user-a', storage)], []);

		storage.setItem(ignoredStorageKey('user-a'), JSON.stringify({ id: 'sv:1' }));
		assert.deepEqual([...readIgnoredIds('user-a', storage)], []);

		storage.setItem(ignoredStorageKey('user-a'), JSON.stringify(['sv:1', '', 42, null, 'sv:2']));
		assert.deepEqual([...readIgnoredIds('user-a', storage)], ['sv:1', 'sv:2']);
	});

	test('clearAllIgnored removes only ignored-overdue keys', () => {
		const storage = createMemoryStorage();
		storage.setItem('raven-other-key', 'keep-me');
		storage.setItem(`${IGNORED_OVERDUE_PREFIX}u1`, JSON.stringify(['sv:1']));
		storage.setItem(`${IGNORED_OVERDUE_PREFIX}u2`, JSON.stringify(['sv:2']));

		clearAllIgnored(storage);

		assert.equal(storage.getItem('raven-other-key'), 'keep-me');
		assert.equal(storage.getItem(`${IGNORED_OVERDUE_PREFIX}u1`), null);
		assert.equal(storage.getItem(`${IGNORED_OVERDUE_PREFIX}u2`), null);
	});
});

describe('Stage 5 Fix Wave 2 helpers', () => {
	const rules: IgnoreRuleLike[] = [
		{ id: 'rule-1', course_id: 'gc-course-1', pattern_sig: 'aaaa1111', display_label: 'Warmup #', mode: 'past_due' }
	];

	test('resolveRestoreOverridePayload uses rule course/sig only for rule-hidden items (M1)', () => {
		// Hidden by pattern rule -> look up rule's course_id & pattern_sig.
		assert.deepEqual(
			resolveRestoreOverridePayload(
				{ course_id: 'sv-course-1', pattern_sig: 'wrong-sig', ignored_by_pattern_id: 'rule-1' },
				rules
			),
			{ course_id: 'gc-course-1', pattern_sig: 'aaaa1111' }
		);

		// Manual ignore -> ALWAYS send pattern_sig: null even if caller passed one.
		assert.deepEqual(
			resolveRestoreOverridePayload(
				{ course_id: 'sv-course-1', pattern_sig: 'aaaa1111', ignored_by_pattern_id: null },
				rules
			),
			{ course_id: 'sv-course-1', pattern_sig: null }
		);

		// Rule not yet loaded in client -> fallback to item fields.
		assert.deepEqual(
			resolveRestoreOverridePayload(
				{ course_id: 'gc-course-2', pattern_sig: 'bbbb2222', ignored_by_pattern_id: 'rule-missing' },
				rules
			),
			{ course_id: 'gc-course-2', pattern_sig: 'bbbb2222' }
		);
	});

	test('resolveSuggestedModeForHint uses matching suggestion mode and falls back to past_due (N5)', () => {
		const suggestions = [
			{ course_id: 'c1', pattern_sig: 'sig-always', suggested_mode: 'always' as const },
			{ course_id: 'c1', pattern_sig: 'sig-past', suggested_mode: 'past_due' as const }
		];
		assert.equal(resolveSuggestedModeForHint({ course_id: 'c1', pattern_sig: 'sig-always' }, suggestions), 'always');
		assert.equal(resolveSuggestedModeForHint({ course_id: 'c1', pattern_sig: 'sig-past' }, suggestions), 'past_due');
		assert.equal(resolveSuggestedModeForHint({ course_id: 'c1', pattern_sig: 'unknown' }, suggestions), 'past_due');
		assert.equal(resolveSuggestedModeForHint({ course_id: 'c1', pattern_sig: 'sig-always' }, undefined), 'past_due');
	});

	test('linkedDueItemIds and findIgnoredDueItemId check linked gc ids (N12)', () => {
		const links = [
			{ gc_course_id: 'gc1', gc_coursework_id: 'cw1' },
			{ gc_course_id: 'gc1', gc_coursework_id: 'cw1' },
			{ gc_course_id: 'gc2', gc_coursework_id: 'cw2' }
		];
		assert.deepEqual(linkedDueItemIds('sv:c1:a1', links), [
			'sv:c1:a1',
			'gc:gc1:cw1',
			'gc:gc2:cw2'
		]);
		const ignored = new Set(['gc:gc2:cw2']);
		assert.equal(findIgnoredDueItemId('sv:c1:a1', links, (id) => ignored.has(id)), 'gc:gc2:cw2');
		assert.equal(findIgnoredDueItemId('sv:c1:a1', links, () => false), null);
	});

	test('chunkIds batches legacy local ignores in chunks of 500 (N9)', () => {
		assert.equal(MIGRATE_LOCAL_BATCH_SIZE, 500);
		assert.deepEqual(chunkIds([]), []);
		const items = Array.from({ length: 1205 }, (_, i) => `sv:c1:${i}`);
		const chunks = chunkIds(items);
		assert.deepEqual(
			chunks.map((c) => c.length),
			[500, 500, 205]
		);
		assert.deepEqual(chunks.flat(), items);
	});

	test('TempRuleCancelTracker handles cancel-while-inflight and re-add races (N10)', () => {
		const tracker = new TempRuleCancelTracker();
		const tempId = 'temp:c1:sig1';

		// Normal create completes -> keep.
		const e1 = tracker.begin(tempId);
		assert.equal(tracker.finish(tempId, e1), 'keep');

		// Create cancelled before resolving -> delete_created.
		const e2 = tracker.begin(tempId);
		assert.equal(tracker.cancel(tempId), true);
		assert.equal(tracker.cancel(tempId), false);
		assert.equal(tracker.finish(tempId, e2), 'delete_created');

		// Create cancelled, then user quickly re-adds before first resolves -> superseded.
		const e3 = tracker.begin(tempId);
		tracker.cancel(tempId);
		const e4 = tracker.begin(tempId);
		assert.equal(tracker.finish(tempId, e3), 'superseded');
		assert.equal(tracker.finish(tempId, e4), 'keep');
	});

	test('mergeServerIgnoreState preserves in-flight and newer settled mutations (N11)', () => {
		type Ov = { item_id: string; state: -1 | 1 };
		const server = {
			patterns: [
				{ id: 'r1', course_id: 'c1', pattern_sig: 's1', display_label: 'A', mode: 'past_due' as const },
				{ id: 'r2', course_id: 'c1', pattern_sig: 's2', display_label: 'B', mode: 'past_due' as const }
			],
			overrides: [
				{ item_id: 'i1', state: -1 as const },
				{ item_id: 'i2', state: -1 as const }
			]
		};
		const overrideMuts = new Map<string, PendingOverrideMutation<Ov>>([
			['i1', { version: 2, override: { item_id: 'i1', state: 1 }, settled: false }],
			['i3', { version: 3, override: { item_id: 'i3', state: -1 }, settled: true }],
			['i2', { version: 1, override: { item_id: 'i2', state: 1 }, settled: true }]
		]);
		const patternMuts = new Map<string, PendingPatternMutation<IgnoreRuleLike>>([
			[
				patternRuleKey('c1', 's1'),
				{ version: 2, action: 'delete', id: 'r1', settled: false }
			],
			[
				patternRuleKey('c1', 's3'),
				{
					version: 3,
					action: 'upsert',
					pattern: { id: 'temp:c1:s3', course_id: 'c1', pattern_sig: 's3', display_label: 'C', mode: 'always' },
					settled: false
				}
			]
		]);

		const merged = mergeServerIgnoreState(server, 1, overrideMuts, patternMuts);
		assert.equal(merged.overrides.get('i1')?.state, 1); // in-flight preserved
		assert.equal(merged.overrides.get('i3')?.state, -1); // newer settled preserved
		assert.equal(merged.overrides.get('i2')?.state, -1); // older settled does not overwrite server
		assert.deepEqual(
			merged.patterns.map((p) => p.id),
			['r2', 'temp:c1:s3']
		);
	});

	test('debounced reapply scheduler coalesces calls and prunePendingRestores uses startSeq (M3/M4)', () => {
		let nextId = 1;
		const scheduled = new Map<number, { fn: () => void; ms: number }>();
		const timers = {
			setTimeout: (fn: () => void, ms: number) => {
				const id = nextId++;
				scheduled.set(id, { fn, ms });
				return id as unknown as ReturnType<typeof setTimeout>;
			},
			clearTimeout: (handle: ReturnType<typeof setTimeout>) => {
				scheduled.delete(handle as unknown as number);
			}
		};

		let runs = 0;
		const scheduler = createDebouncedScheduler(150, () => {
			runs += 1;
		}, timers);

		scheduler.schedule();
		scheduler.schedule();
		scheduler.schedule();
		assert.equal(scheduled.size, 1);
		assert.equal([...scheduled.values()][0].ms, 150);
		assert.equal(scheduler.pending(), true);

		const [firstId, firstTimer] = [...scheduled.entries()][0];
		scheduled.delete(firstId);
		firstTimer.fn();
		assert.equal(runs, 1);
		assert.equal(scheduler.pending(), false);

		scheduler.schedule();
		scheduler.cancel();
		assert.equal(scheduled.size, 0);
		assert.equal(scheduler.pending(), false);

		const pending = new Map<string, number>([
			['a', 1],
			['b', 2],
			['c', Number.POSITIVE_INFINITY]
		]);
		// Load starting at seq 2 clears 'a' (2 > 1), keeps 'b' (2 <= 2) and in-flight 'c'.
		const afterSeq2 = prunePendingRestores(pending, 2);
		assert.deepEqual([...afterSeq2.entries()], [
			['b', 2],
			['c', Number.POSITIVE_INFINITY]
		]);
	});
});
