import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
	CACHE_PREFIX,
	MAX_AGE_MS,
	STALE_MS,
	cacheKey,
	clearAllCaches,
	clearAllStudentVueCaches,
	emptyCache,
	isStale,
	newer,
	openCache,
	parseCache,
	readCache,
	saveCache,
	sweepCaches,
	withCourses,
	withDetail,
	writeCache,
	type CacheStorages,
	type ClassDetail,
	type StudentVueCache
} from './cache.ts';
import type { CourseListItem } from '../api/studentvue';

// Synthetic fixtures only: no real students, classes, teachers or grades.

/** A `Storage` in memory; `quotaBytes` makes `setItem` throw like a full disk. */
class MemoryStorage implements Storage {
	private map = new Map<string, string>();
	private quotaBytes: number;
	constructor(quotaBytes = Infinity) {
		this.quotaBytes = quotaBytes;
	}
	get length(): number {
		return this.map.size;
	}
	key(index: number): string | null {
		return [...this.map.keys()][index] ?? null;
	}
	getItem(key: string): string | null {
		return this.map.get(key) ?? null;
	}
	setItem(key: string, value: string): void {
		const used = [...this.map].reduce((n, [k, v]) => n + (k === key ? 0 : k.length + v.length), 0);
		if (used + key.length + value.length > this.quotaBytes) {
			const err = new Error('The quota has been exceeded.');
			err.name = 'QuotaExceededError';
			throw err;
		}
		this.map.set(key, String(value));
	}
	removeItem(key: string): void {
		this.map.delete(key);
	}
	clear(): void {
		this.map.clear();
	}
	keys(): string[] {
		return [...this.map.keys()];
	}
}

/** A `Storage` whose every call throws, like a blocked one. */
const brokenStorage = new Proxy({} as Storage, {
	get() {
		throw new Error('SecurityError');
	}
});

const NOW = Date.parse('2026-03-01T12:00:00Z');

function storages(local = new MemoryStorage(), session = new MemoryStorage()) {
	return { local, session } satisfies CacheStorages;
}

function course(id: string, percent: number | null = 90): CourseListItem {
	return {
		id,
		source: 'sv',
		external_id: `ext-${id}`,
		name: `Test Class ${id}`,
		period: '1',
		teacher: 'Teacher A',
		room: '100',
		mark: 'A',
		percent,
		missing_count: 0,
		upcoming_count: 1,
		google_classroom_url: null
	};
}

function detail(courseId: string): ClassDetail {
	return {
		course_id: courseId,
		class_name: `Test Class ${courseId}`,
		teacher: 'Teacher A',
		room: '100',
		periods: [],
		active_period_gu: 'period-1',
		mark: 'A',
		percent: 91.5,
		is_weighting_on: false,
		percentage_rounding_on: false,
		percentage_rounding_places: 0,
		missing_count: 0,
		upcoming_count: 0,
		categories: [],
		assignments: []
	};
}

function filled(userId: string, now = NOW): StudentVueCache {
	const base = withCourses(
		emptyCache(userId, now),
		{
			courses: [course('c1'), course('c2', 78.25)],
			lastSyncedAt: new Date(now - 60_000).toISOString(),
			workerNeedsRelogin: false,
			courseSuggestionsCount: 2
		},
		now
	);
	return withDetail(base, 'c1', detail('c1'), now);
}

test('keys are per student and versioned under one prefix', () => {
	assert.equal(cacheKey('user-a'), 'raven-sv-cache:v1:user-a');
	assert.ok(cacheKey('user-b').startsWith(CACHE_PREFIX));
	assert.notEqual(cacheKey('user-a'), cacheKey('user-b'));
});

test('every blob carries its owner, write time and a 7-day expiry', () => {
	const cache = emptyCache('user-a', NOW);
	assert.equal(cache.userId, 'user-a');
	assert.equal(cache.cachedAt, NOW);
	assert.equal(cache.expiresAt, NOW + MAX_AGE_MS);
	assert.equal(MAX_AGE_MS, 7 * 24 * 60 * 60 * 1000);
});

test('persistent: grades go to localStorage under the student key and hydrate back', () => {
	const s = storages();
	assert.equal(saveCache(s, true, filled('user-a')), true);
	assert.deepEqual(s.local.keys(), [cacheKey('user-a')]);
	assert.deepEqual(s.session.keys(), []);

	const opened = openCache(s, 'user-a', true, NOW + 1000);
	assert.ok(opened);
	assert.deepEqual(
		opened.courses.map((c) => c.id),
		['c1', 'c2']
	);
	assert.equal(opened.courses[1].percent, 78.25);
	assert.equal(opened.courseSuggestionsCount, 2);
	assert.equal(opened.details.c1.value.course_id, 'c1');
	assert.equal(opened.details.c1.at, NOW);
});

test('non-persistent: grades never reach localStorage, only sessionStorage', () => {
	const s = storages();
	assert.equal(saveCache(s, false, filled('user-a')), true);
	assert.deepEqual(s.local.keys(), []);
	assert.deepEqual(s.session.keys(), [cacheKey('user-a')]);
	assert.equal(openCache(s, 'user-a', false, NOW)?.details.c1.value.percent, 91.5);
	assert.deepEqual(s.local.keys(), []);
});

test('non-persistent: a leftover localStorage copy is moved out of localStorage', () => {
	const s = storages();
	writeCache(s.local, filled('user-a'));
	const opened = openCache(s, 'user-a', false, NOW);
	assert.equal(opened?.courses.length, 2);
	assert.deepEqual(s.local.keys(), []);
	assert.deepEqual(s.session.keys(), [cacheKey('user-a')]);
});

test('non-persistent with no copy anywhere still wipes stray localStorage keys', () => {
	const s = storages();
	s.local.setItem(cacheKey('user-a'), '{broken');
	s.local.setItem(cacheKey('user-b'), JSON.stringify(filled('user-b')));
	assert.equal(openCache(s, 'user-a', false, NOW), null);
	assert.deepEqual(s.local.keys(), []);
});

test('turning "Keep me logged in" on moves the session copy into localStorage', () => {
	const s = storages();
	saveCache(s, false, filled('user-a'));
	const opened = openCache(s, 'user-a', true, NOW);
	assert.equal(opened?.courses.length, 2);
	assert.deepEqual(s.local.keys(), [cacheKey('user-a')]);
	assert.deepEqual(s.session.keys(), []);
});

test('when both storages hold a copy, the newer one wins', () => {
	const s = storages();
	const old = filled('user-a', NOW - 10_000);
	const fresh = withCourses(filled('user-a', NOW), { ...filled('user-a'), courses: [course('c9')] }, NOW);
	writeCache(s.local, old);
	writeCache(s.session, fresh);
	assert.deepEqual(
		openCache(s, 'user-a', true, NOW + 1)?.courses.map((c) => c.id),
		['c9']
	);
	assert.equal(newer(old, fresh), fresh);
	assert.equal(newer(fresh, old), fresh);
	assert.equal(newer(null, old), old);
	assert.equal(newer(old, null), old);
});

test('account switch: the previous student is wiped from both storages', () => {
	const s = storages();
	saveCache(s, true, filled('user-a'));
	writeCache(s.session, filled('user-a'));
	assert.equal(openCache(s, 'user-b', true, NOW), null);
	assert.deepEqual(s.local.keys(), []);
	assert.deepEqual(s.session.keys(), []);
	assert.equal(readCache(s.local, 'user-a', NOW), null);
});

test('the sweep keeps only the current student and leaves unrelated keys alone', () => {
	const s = storages();
	writeCache(s.local, filled('user-a'));
	writeCache(s.local, filled('user-b'));
	writeCache(s.session, filled('user-c'));
	s.local.setItem('raven-sv-cache:v0:user-a', '{}');
	s.local.setItem('raven-classroom-cache', '{"userId":"user-a"}');
	s.local.setItem('raven-theme', 'dark');
	sweepCaches(s, 'user-a', NOW);
	assert.deepEqual(s.local.keys().sort(), [cacheKey('user-a'), 'raven-classroom-cache', 'raven-theme'].sort());
	assert.deepEqual(s.session.keys(), []);
});

test('logout / 401: clearing removes every student cache from both storages', () => {
	const s = storages();
	writeCache(s.local, filled('user-a'));
	writeCache(s.local, filled('user-b'));
	writeCache(s.session, filled('user-a'));
	s.local.setItem('raven-theme', 'dark');
	clearAllCaches(s);
	assert.deepEqual(s.local.keys(), ['raven-theme']);
	assert.deepEqual(s.session.keys(), []);

	writeCache(s.local, filled('user-c'));
	writeCache(s.session, filled('user-d'));
	clearAllStudentVueCaches(s);
	assert.deepEqual(s.local.keys(), ['raven-theme']);
	assert.deepEqual(s.session.keys(), []);
});

test('expiry: a blob is rejected and deleted from the moment it expires', () => {
	const s = storages();
	const cache = filled('user-a', NOW);
	writeCache(s.local, cache);
	assert.ok(readCache(s.local, 'user-a', cache.expiresAt - 1));
	assert.equal(readCache(s.local, 'user-a', cache.expiresAt), null);
	assert.deepEqual(s.local.keys(), []);

	writeCache(s.session, cache);
	assert.equal(openCache(s, 'user-a', false, cache.expiresAt + 1), null);
	assert.deepEqual(s.session.keys(), []);
});

test('every write pushes the expiry out by 7 days from that write', () => {
	const cache = filled('user-a', NOW);
	const later = NOW + 3 * 24 * 60 * 60 * 1000;
	const updated = withDetail(cache, 'c2', detail('c2'), later);
	assert.equal(updated.cachedAt, later);
	assert.equal(updated.expiresAt, later + MAX_AGE_MS);
	assert.equal(cache.details.c2, undefined, 'the original blob is not changed');
});

test('a new course list drops class pages for classes that are gone', () => {
	const cache = withDetail(filled('user-a'), 'c2', detail('c2'), NOW);
	const next = withCourses(cache, { ...cache, courses: [course('c2')] }, NOW + 1);
	assert.deepEqual(Object.keys(next.details), ['c2']);
	assert.deepEqual(
		next.courses.map((c) => c.id),
		['c2']
	);
});

test('stale-while-revalidate: old by age, or fetched before the last sync', () => {
	assert.equal(STALE_MS, 5 * 60_000);
	assert.equal(isStale(NOW - 1000, null, NOW), false);
	assert.equal(isStale(NOW - STALE_MS + 1, null, NOW), false);
	assert.equal(isStale(NOW - STALE_MS, null, NOW), true);
	assert.equal(isStale(NOW - 1000, new Date(NOW - 500).toISOString(), NOW), true);
	assert.equal(isStale(NOW - 1000, new Date(NOW - 2000).toISOString(), NOW), false);
});

test('broken, foreign or old-version blobs read as no cache and are deleted', () => {
	const good = filled('user-a');
	const bad: (string | null)[] = [
		null,
		'',
		'{',
		'null',
		'42',
		'[]',
		JSON.stringify({ ...good, v: 0 }),
		JSON.stringify({ ...good, v: 2 }),
		JSON.stringify({ ...good, userId: 'user-b' }),
		JSON.stringify({ ...good, courses: null }),
		JSON.stringify({ ...good, details: null }),
		JSON.stringify({ ...good, expiresAt: 'soon' }),
		JSON.stringify({ ...good, cachedAt: undefined })
	];
	for (const raw of bad) {
		assert.equal(parseCache(raw, 'user-a', NOW), null, String(raw));
		if (raw === null) continue;
		const s = new MemoryStorage();
		s.setItem(cacheKey('user-a'), raw);
		assert.equal(readCache(s, 'user-a', NOW), null);
		assert.deepEqual(s.keys(), [], `deleted: ${raw}`);
	}
	assert.deepEqual(parseCache(JSON.stringify(good), 'user-a', NOW), good);
});

test('a blob stored under the wrong key for another student is never read', () => {
	const s = storages();
	s.local.setItem(cacheKey('user-a'), JSON.stringify(filled('user-b')));
	assert.equal(openCache(s, 'user-a', true, NOW), null);
	assert.deepEqual(s.local.keys(), []);
});

test('quota: a full disk drops class pages first, then the whole blob, and never throws', () => {
	const cache = withDetail(filled('user-a'), 'c2', detail('c2'), NOW);
	const coursesOnly = JSON.stringify({ ...cache, details: {} }).length + cacheKey('user-a').length;

	const tight = new MemoryStorage(coursesOnly);
	assert.equal(writeCache(tight, cache), true);
	assert.deepEqual(readCache(tight, 'user-a', NOW)?.details, {});
	assert.equal(readCache(tight, 'user-a', NOW)?.courses.length, 2);

	const full = new MemoryStorage(10);
	full.setItem('x', 'y');
	assert.equal(writeCache(full, cache), false);
	assert.deepEqual(full.keys(), ['x']);
});

test('quota: an older copy is removed rather than outliving a failed write', () => {
	const s = storages(new MemoryStorage(200));
	s.local.setItem(cacheKey('user-a'), 'stale');
	assert.equal(saveCache(s, true, filled('user-a')), false);
	assert.deepEqual(s.local.keys(), []);
});

test('blocked or missing storage degrades to memory without throwing', () => {
	const cache = filled('user-a');
	const none: CacheStorages = { local: null, session: null };
	const blocked: CacheStorages = { local: brokenStorage, session: brokenStorage };
	for (const s of [none, blocked]) {
		assert.equal(saveCache(s, true, cache), false);
		assert.equal(saveCache(s, false, cache), false);
		assert.equal(openCache(s, 'user-a', true, NOW), null);
		assert.doesNotThrow(() => sweepCaches(s, 'user-a', NOW));
		assert.doesNotThrow(() => clearAllCaches(s));
		assert.equal(readCache(s.local, 'user-a', NOW), null);
		assert.equal(writeCache(s.session, cache), false);
	}
});
