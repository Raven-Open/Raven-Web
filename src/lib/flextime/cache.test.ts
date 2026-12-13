import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import {
	clearAllFlexCaches,
	flexCacheKey,
	MAX_AGE_MS,
	readFlexCache,
	writeFlexCache,
	type FlexCacheData,
	type FlexCacheStorages
} from './cache.ts';

function memoryStorage(failWrites = false): Storage {
	const data = new Map<string, string>();
	return {
		get length() {
			return data.size;
		},
		clear: () => data.clear(),
		getItem: (k: string) => (data.has(k) ? data.get(k)! : null),
		key: (i: number) => [...data.keys()][i] ?? null,
		removeItem: (k: string) => void data.delete(k),
		setItem: (k: string, v: string) => {
			if (failWrites) throw new Error('QuotaExceededError');
			data.set(k, String(v));
		}
	};
}

const stores = (): FlexCacheStorages => ({ local: memoryStorage(), session: memoryStorage() });

const data = (): FlexCacheData =>
	({
		status: { connected: true, needs_relogin: false },
		defaultSignup: null,
		preregs: [],
		activities: [],
		periods: [],
		syncedAt: '2026-12-13T10:00:00.000Z'
	}) as unknown as FlexCacheData;

describe('flex cache', () => {
	test('persistent goes to localStorage only and reads back', () => {
		const s = stores();
		assert.equal(writeFlexCache('u1', true, data(), s, 1000), true);
		assert.ok(s.local!.getItem(flexCacheKey('u1')));
		assert.equal(s.session!.getItem(flexCacheKey('u1')), null);
		const c = readFlexCache('u1', s, 2000);
		assert.equal(c?.syncedAt, '2026-12-13T10:00:00.000Z');
		assert.equal(c?.userId, 'u1');
	});

	test('non-persistent stays out of localStorage', () => {
		const s = stores();
		writeFlexCache('u1', true, data(), s, 1000);
		writeFlexCache('u1', false, data(), s, 2000);
		assert.equal(s.local!.getItem(flexCacheKey('u1')), null);
		assert.ok(s.session!.getItem(flexCacheKey('u1')));
	});

	test('expired and corrupt blobs are dropped', () => {
		const s = stores();
		writeFlexCache('u1', true, data(), s, 1000);
		assert.equal(readFlexCache('u1', s, 1000 + MAX_AGE_MS), null);
		assert.equal(s.local!.getItem(flexCacheKey('u1')), null);
		s.local!.setItem(flexCacheKey('u1'), '{nope');
		assert.equal(readFlexCache('u1', s), null);
		assert.equal(s.local!.getItem(flexCacheKey('u1')), null);
	});

	test('per-user isolation', () => {
		const s = stores();
		writeFlexCache('u1', true, data(), s);
		assert.equal(readFlexCache('u2', s), null);
		// A blob copied under another user's key is rejected.
		s.local!.setItem(flexCacheKey('u2'), s.local!.getItem(flexCacheKey('u1'))!);
		assert.equal(readFlexCache('u2', s), null);
	});

	test('quota errors return false and leave no stale copy', () => {
		const s: FlexCacheStorages = { local: memoryStorage(true), session: memoryStorage() };
		assert.equal(writeFlexCache('u1', true, data(), s), false);
		assert.equal(readFlexCache('u1', s), null);
		assert.equal(writeFlexCache('u1', true, data(), { local: null, session: null }), false);
	});

	test('clearAllFlexCaches removes every user from both storages only', () => {
		const s = stores();
		writeFlexCache('u1', true, data(), s);
		writeFlexCache('u2', false, data(), s);
		s.local!.setItem('other', 'keep');
		clearAllFlexCaches(s);
		assert.equal(readFlexCache('u1', s), null);
		assert.equal(readFlexCache('u2', s), null);
		assert.equal(s.local!.getItem('other'), 'keep');
	});
});
