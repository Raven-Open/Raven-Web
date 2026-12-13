import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
	clearAllRestoreState,
	clearBackRestore,
	clearDraft,
	markBackRestore,
	readClassTab,
	readDraft,
	readOpenAssignment,
	readScroll,
	saveClassTab,
	saveDraft,
	saveOpenAssignment,
	saveScroll,
	takeBackRestore
} from './restore.ts';

function memoryStorage(): Storage {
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
			data.set(key, value);
		}
	};
}

function brokenStorage(): Storage {
	const fail = () => {
		throw new Error('QuotaExceededError');
	};
	return {
		get length() {
			return 0;
		},
		clear: fail,
		getItem: fail,
		key: fail,
		removeItem: fail,
		setItem: fail
	};
}

/* ---------------- scroll ---------------- */

test('scroll positions save, round, clamp, and read back per route key', () => {
	const storage = memoryStorage();
	assert.equal(readScroll('/classes', storage), null);

	saveScroll('/classes', 412.7, storage);
	saveScroll('/attendance', 88, storage);
	assert.equal(readScroll('/classes', storage), 413);
	assert.equal(readScroll('/attendance', storage), 88);

	saveScroll('/classes', -25, storage);
	assert.equal(readScroll('/classes', storage), 0);

	saveScroll('/classes', Number.NaN, storage);
	assert.equal(readScroll('/classes', storage), 0);

	saveScroll('', 100, storage);
	assert.equal(readScroll('', storage), null);
});

test('scroll storage prunes oldest entries past capacity while keeping recently updated ones', () => {
	const storage = memoryStorage();
	for (let i = 0; i < 65; i++) {
		saveScroll(`/route-${i}`, i * 10, storage);
	}
	assert.equal(readScroll('/route-0', storage), null);
	assert.equal(readScroll('/route-4', storage), null);
	assert.equal(readScroll('/route-5', storage), 50);
	assert.equal(readScroll('/route-64', storage), 640);

	// Touching an old key refreshes its recency.
	saveScroll('/route-5', 555, storage);
	for (let i = 65; i < 70; i++) {
		saveScroll(`/route-${i}`, i * 10, storage);
	}
	assert.equal(readScroll('/route-5', storage), 555);
	assert.equal(readScroll('/route-6', storage), null);
});

/* ---------------- class tab ---------------- */

test('class tabs persist per class and reject invalid values', () => {
	const storage = memoryStorage();
	assert.equal(readClassTab('course-1', storage), null);

	saveClassTab('course-1', 'classwork', storage);
	saveClassTab('course-2', 'announcements', storage);
	assert.equal(readClassTab('course-1', storage), 'classwork');
	assert.equal(readClassTab('course-2', storage), 'announcements');

	saveClassTab('course-1', 'grades', storage);
	assert.equal(readClassTab('course-1', storage), 'grades');

	storage.setItem('raven-nav-class-tabs', JSON.stringify({ 'course-1': 'bogus' }));
	assert.equal(readClassTab('course-1', storage), null);
});

test('class tab storage prunes oldest classes past capacity', () => {
	const storage = memoryStorage();
	for (let i = 0; i < 55; i++) {
		saveClassTab(`c-${i}`, i % 2 === 0 ? 'grades' : 'classwork', storage);
	}
	assert.equal(readClassTab('c-0', storage), null);
	assert.equal(readClassTab('c-4', storage), null);
	assert.equal(readClassTab('c-5', storage), 'classwork');
	assert.equal(readClassTab('c-54', storage), 'grades');
});

/* ---------------- open assignment ---------------- */

test('open assignment tracks the last opened work id per class', () => {
	const storage = memoryStorage();
	assert.equal(readOpenAssignment('c-1', storage), null);

	saveOpenAssignment('c-1', 'work-10', storage);
	saveOpenAssignment('c-2', 'work-20', storage);
	assert.equal(readOpenAssignment('c-1', storage), 'work-10');
	assert.equal(readOpenAssignment('c-2', storage), 'work-20');

	saveOpenAssignment('c-1', 'work-11', storage);
	assert.equal(readOpenAssignment('c-1', storage), 'work-11');

	// Empty ids are ignored.
	saveOpenAssignment('c-1', '', storage);
	assert.equal(readOpenAssignment('c-1', storage), 'work-11');
});

/* ---------------- drafts ---------------- */

test('drafts save, read, overwrite, and clear strings and structured objects', () => {
	const storage = memoryStorage();
	assert.equal(readDraft('assignment:c-1:w-1', storage), null);

	saveDraft('assignment:c-1:w-1', 'Updated note', storage);
	assert.equal(readDraft('assignment:c-1:w-1', storage), 'Updated note');

	saveDraft('assignment:c-1:w-2', { title: 'Lab 3', due: '2026-12-15' }, storage);
	assert.deepEqual(readDraft<{ title: string; due: string }>('assignment:c-1:w-2', storage), {
		title: 'Lab 3',
		due: '2026-12-15'
	});

	clearDraft('assignment:c-1:w-1', storage);
	assert.equal(readDraft('assignment:c-1:w-1', storage), null);
	assert.deepEqual(readDraft<{ title: string; due: string }>('assignment:c-1:w-2', storage), {
		title: 'Lab 3',
		due: '2026-12-15'
	});
});

test('draft storage prunes oldest drafts past capacity', () => {
	const storage = memoryStorage();
	for (let i = 0; i < 35; i++) {
		saveDraft(`d-${i}`, `val-${i}`, storage);
	}
	assert.equal(readDraft('d-0', storage), null);
	assert.equal(readDraft('d-4', storage), null);
	assert.equal(readDraft('d-5', storage), 'val-5');
	assert.equal(readDraft('d-34', storage), 'val-34');
});

/* ---------------- safety ---------------- */

test('broken or unavailable storage never throws', () => {
	const broken = brokenStorage();
	assert.doesNotThrow(() => saveScroll('/classes', 100, broken));
	assert.equal(readScroll('/classes', broken), null);
	assert.doesNotThrow(() => saveClassTab('c-1', 'classwork', broken));
	assert.equal(readClassTab('c-1', broken), null);
	assert.doesNotThrow(() => saveOpenAssignment('c-1', 'w-1', broken));
	assert.equal(readOpenAssignment('c-1', broken), null);
	assert.doesNotThrow(() => saveDraft('k', 'v', broken));
	assert.equal(readDraft('k', broken), null);
	assert.doesNotThrow(() => clearDraft('k', broken));

	assert.equal(readScroll('/classes', null), null);
	assert.equal(readDraft('k', null), null);
});

test('corrupt JSON in storage falls back cleanly', () => {
	const storage = memoryStorage();
	storage.setItem('raven-nav-scroll', '{not-json');
	storage.setItem('raven-nav-class-tabs', '[]');
	storage.setItem('raven-nav-open-assignments', '42');
	storage.setItem('raven-nav-draft:k', '{bad');
	storage.setItem('raven-nav-draft-keys', 'bad');

	assert.equal(readScroll('/classes', storage), null);
	assert.equal(readClassTab('c-1', storage), null);
	assert.equal(readOpenAssignment('c-1', storage), null);
	assert.equal(readDraft('k', storage), null);

	saveScroll('/classes', 200, storage);
	assert.equal(readScroll('/classes', storage), 200);
});

test('back restore is one-shot and only for the marked route', () => {
	const storage = memoryStorage();
	saveScroll('/attendance', 320, storage);
	saveScroll('/flextime', 90, storage);

	// No Back navigation: nothing to restore, even though an offset is saved.
	assert.equal(takeBackRestore('/attendance', storage), null);

	markBackRestore('/attendance');
	assert.equal(takeBackRestore('/flextime', storage), null, 'other route does not consume it');
	assert.equal(takeBackRestore('/attendance', storage), 320);
	assert.equal(takeBackRestore('/attendance', storage), null, 'second call (data refresh) gets nothing');

	markBackRestore('/flextime');
	clearBackRestore();
	assert.equal(takeBackRestore('/flextime', storage), null, 'forward navigation clears the mark');

	markBackRestore('/never-saved');
	assert.equal(takeBackRestore('/never-saved', storage), null);
});

test('clearAllRestoreState removes scroll, tabs, open assignments, drafts and pending restore', () => {
	const storage = memoryStorage();
	storage.setItem('unrelated', 'keep');
	saveScroll('/classes', 10, storage);
	saveClassTab('c-1', 'classwork', storage);
	saveOpenAssignment('c-1', 'w-1', storage);
	saveDraft('assignment-draft:c-1/w-1', { title: 'unsaved' }, storage);
	markBackRestore('/classes');

	clearAllRestoreState(storage);

	assert.equal(readScroll('/classes', storage), null);
	assert.equal(readClassTab('c-1', storage), null);
	assert.equal(readOpenAssignment('c-1', storage), null);
	assert.equal(readDraft('assignment-draft:c-1/w-1', storage), null);
	assert.equal(storage.getItem('unrelated'), 'keep');
	assert.equal(storage.length, 1);
	assert.equal(takeBackRestore('/classes', storage), null);
	assert.doesNotThrow(() => clearAllRestoreState(null));
});
