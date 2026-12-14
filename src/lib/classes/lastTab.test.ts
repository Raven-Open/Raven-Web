import { test } from 'node:test';
import assert from 'node:assert/strict';
import { lastTab, rememberTab } from './lastTab.ts';

function memoryStorage(initial: Record<string, string> = {}): Storage {
	const map = new Map(Object.entries(initial));
	return {
		get length() {
			return map.size;
		},
		clear: () => map.clear(),
		getItem: (k: string) => map.get(k) ?? null,
		key: (i: number) => [...map.keys()][i] ?? null,
		removeItem: (k: string) => void map.delete(k),
		setItem: (k: string, v: string) => void map.set(k, String(v))
	};
}

test('empty storage has no remembered tab', () => {
	assert.equal(lastTab('a', memoryStorage()), null);
	assert.equal(lastTab(undefined, null), null);
});

test('one tab is shared across classes, even over legacy per-class entries', () => {
	const storage = memoryStorage({
		'raven-class-tabs': JSON.stringify({ b: 'announcements', '*': 'announcements' })
	});
	rememberTab('a', 'grades', storage);
	assert.equal(lastTab('a', storage), 'grades');
	assert.equal(lastTab('b', storage), 'grades');
});

test('legacy "*" entry is used until the new key is set', () => {
	const storage = memoryStorage({ 'raven-class-tabs': JSON.stringify({ '*': 'classwork' }) });
	assert.equal(lastTab(undefined, storage), 'classwork');
	rememberTab('classwork', undefined, storage);
	rememberTab('announcements', undefined, storage);
	assert.equal(lastTab(undefined, storage), 'announcements');
});

test('invalid values and corrupt legacy data are ignored', () => {
	const storage = memoryStorage({ 'raven-class-tab:v1': 'nope', 'raven-class-tabs': '{bad' });
	assert.equal(lastTab('a', storage), null);
	rememberTab('a', undefined, storage);
	assert.equal(lastTab('a', storage), null);
});
