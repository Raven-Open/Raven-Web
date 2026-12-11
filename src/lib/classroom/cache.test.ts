import { test } from 'node:test';
import assert from 'node:assert/strict';
import { emptyCache, isStale, oldestSync, parseCache, STALE_MS } from './cache.ts';

test('a stored cache is only read back by the student it belongs to', () => {
	const raw = JSON.stringify(emptyCache('a'));
	assert.deepEqual(parseCache(raw, 'a'), emptyCache('a'));
	assert.equal(parseCache(raw, 'b'), null);
});

test('missing or broken storage reads as no cache', () => {
	for (const raw of [null, '', '{', 'null', '{"userId":"a"}', '{"userId":"a","entries":null}']) {
		assert.equal(parseCache(raw, 'a'), null);
	}
});

test('data goes stale with age or after a later sync', () => {
	const now = Date.parse('2026-03-01T12:00:00Z');
	assert.equal(isStale(now - 1000, null, now), false);
	assert.equal(isStale(now - STALE_MS, null, now), true);
	assert.equal(isStale(now - 1000, new Date(now - 500).toISOString(), now), true);
	assert.equal(isStale(now - 1000, new Date(now - 2000).toISOString(), now), false);
});

test('the older sync time wins, and a source that never synced counts as oldest', () => {
	const early = '2026-03-01T09:00:00Z';
	const late = '2026-03-01T11:00:00Z';
	assert.equal(oldestSync([late, early]), early);
	assert.equal(oldestSync([late]), late);
	assert.equal(oldestSync([late, null]), null);
	assert.equal(oldestSync([]), null);
});
