import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import {
	clearAllIgnored,
	IGNORED_OVERDUE_PREFIX,
	ignoredStorageKey,
	isIgnorableOverdueSv,
	readIgnoredIds,
	writeIgnoredIds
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
