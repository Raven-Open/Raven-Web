import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import {
	clearAllCollapsedSections,
	collapsedStorageKey,
	readCollapsedSections,
	writeCollapsedSections
} from './collapsed.ts';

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

describe('collapsed sections', () => {
	test('key is per user', () => {
		assert.equal(collapsedStorageKey('u1'), 'raven-due-collapsed:v1:u1');
	});

	test('round-trips and isolates users', () => {
		const s = memoryStorage();
		writeCollapsedSections('u1', { ignored: false, later: true }, s);
		assert.deepEqual(readCollapsedSections('u1', s), { ignored: false, later: true });
		assert.deepEqual(readCollapsedSections('u2', s), {});
	});

	test('ignores corrupt or non-boolean data', () => {
		const s = memoryStorage();
		s.setItem(collapsedStorageKey('u1'), '{bad');
		assert.deepEqual(readCollapsedSections('u1', s), {});
		s.setItem(collapsedStorageKey('u1'), '[1]');
		assert.deepEqual(readCollapsedSections('u1', s), {});
		s.setItem(collapsedStorageKey('u1'), JSON.stringify({ a: true, b: 'x', c: 1 }));
		assert.deepEqual(readCollapsedSections('u1', s), { a: true });
	});

	test('null storage and quota errors never throw', () => {
		assert.deepEqual(readCollapsedSections('u1', null), {});
		writeCollapsedSections('u1', { a: true }, null);
		writeCollapsedSections('u1', { a: true }, memoryStorage(true));
	});

	test('clearAll removes only collapsed keys', () => {
		const s = memoryStorage();
		writeCollapsedSections('u1', { a: true }, s);
		writeCollapsedSections('u2', { a: true }, s);
		s.setItem('other', 'keep');
		clearAllCollapsedSections(s);
		assert.deepEqual(readCollapsedSections('u1', s), {});
		assert.deepEqual(readCollapsedSections('u2', s), {});
		assert.equal(s.getItem('other'), 'keep');
	});
});
