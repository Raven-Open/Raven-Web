import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
	CLASS_COLOR_IDS,
	CLASS_COLORS_MAX,
	CLASS_COLOR_KEY_MAX,
	clearAllPrefs,
	classColorsEqual,
	defaultPrefs,
	isClassColorId,
	normalizePrefs,
	parsePrefs,
	prefsKey,
	readPrefs,
	sanitizeClassColors,
	withClassColor,
	writePrefs,
	type PrefsStorage
} from './prefs.ts';

class MemoryStorage implements PrefsStorage {
	private data = new Map<string, string>();
	getItem(key: string): string | null {
		return this.data.get(key) ?? null;
	}
	setItem(key: string, value: string): void {
		this.data.set(key, value);
	}
	removeItem(key: string): void {
		this.data.delete(key);
	}
	get length(): number {
		return this.data.size;
	}
	key(index: number): string | null {
		return [...this.data.keys()][index] ?? null;
	}
}

function stores() {
	return { local: new MemoryStorage(), session: new MemoryStorage() };
}

describe('class color ids', () => {
	it('are the eight curated ids', () => {
		assert.deepEqual([...CLASS_COLOR_IDS], [
			'bio', 'history', 'math', 'art', 'english', 'teal', 'amber', 'slate'
		]);
	});

	it('accepts only exact ids', () => {
		for (const id of CLASS_COLOR_IDS) assert.equal(isClassColorId(id), true);
		for (const bad of ['', 'red', 'Bio', ' bio', 'bio ', '#fff', null, undefined, 3, {}]) {
			assert.equal(isClassColorId(bad), false, String(bad));
		}
	});
});

describe('sanitizeClassColors', () => {
	it('keeps valid picks and drops the rest', () => {
		const out = sanitizeClassColors({ a: 'bio', b: 'nope', c: 5, '': 'art', d: null });
		assert.deepEqual(out, { a: 'bio' });
	});

	it('returns an empty map for non-objects', () => {
		for (const raw of [null, undefined, 'bio', 7, ['bio'], true]) {
			assert.deepEqual(sanitizeClassColors(raw), {});
		}
	});

	it('drops over-long keys and unsafe keys', () => {
		const raw = JSON.parse(
			`{"${'k'.repeat(CLASS_COLOR_KEY_MAX + 1)}":"bio","${'k'.repeat(CLASS_COLOR_KEY_MAX)}":"art","__proto__":"bio","constructor":"bio"}`
		);
		const out = sanitizeClassColors(raw);
		assert.deepEqual(Object.keys(out), ['k'.repeat(CLASS_COLOR_KEY_MAX)]);
		assert.equal(Object.getPrototypeOf(out), Object.prototype);
	});

	it('caps the number of entries', () => {
		const raw: Record<string, string> = {};
		for (let i = 0; i < CLASS_COLORS_MAX + 20; i += 1) raw[`c${i}`] = 'teal';
		assert.equal(Object.keys(sanitizeClassColors(raw)).length, CLASS_COLORS_MAX);
	});
});

describe('withClassColor', () => {
	it('sets, replaces and removes one pick without touching the input', () => {
		const start = { a: 'bio' };
		const set = withClassColor(start, 'b', 'amber');
		assert.deepEqual(set, { a: 'bio', b: 'amber' });
		assert.deepEqual(start, { a: 'bio' });
		assert.deepEqual(withClassColor(set, 'a', 'slate'), { a: 'slate', b: 'amber' });
		assert.deepEqual(withClassColor(set, 'a', null), { b: 'amber' });
	});

	it('ignores an unknown color or a bad id', () => {
		assert.deepEqual(withClassColor({ a: 'bio' }, 'b', 'red'), { a: 'bio' });
		assert.deepEqual(withClassColor({ a: 'bio' }, '', 'art'), { a: 'bio' });
		assert.deepEqual(withClassColor({ a: 'bio' }, '__proto__', 'art'), { a: 'bio' });
	});

	it('does not grow past the cap but still allows replacing a pick', () => {
		const full: Record<string, string> = {};
		for (let i = 0; i < CLASS_COLORS_MAX; i += 1) full[`c${i}`] = 'teal';
		assert.equal(Object.keys(withClassColor(full, 'extra', 'art')).length, CLASS_COLORS_MAX);
		assert.equal(withClassColor(full, 'c0', 'art').c0, 'art');
	});
});

describe('classColorsEqual and normalizePrefs', () => {
	it('compares maps by content', () => {
		assert.equal(classColorsEqual({ a: 'bio', b: 'art' }, { b: 'art', a: 'bio' }), true);
		assert.equal(classColorsEqual({ a: 'bio' }, { a: 'art' }), false);
		assert.equal(classColorsEqual({ a: 'bio' }, {}), false);
	});

	it('defaults to blur off and no picks', () => {
		assert.deepEqual(defaultPrefs(), { blurGrades: false, classColors: {} });
		assert.deepEqual(normalizePrefs(null), defaultPrefs());
		assert.deepEqual(normalizePrefs({}), defaultPrefs());
	});

	it('only a real boolean true turns blur on', () => {
		assert.equal(normalizePrefs({ blur_grades: true }).blurGrades, true);
		assert.equal(normalizePrefs({ blur_grades: 'true' }).blurGrades, false);
		assert.equal(normalizePrefs({ blur_grades: 1 }).blurGrades, false);
	});

	it('a missing field keeps the fallback, a present one replaces it', () => {
		const fallback = { blurGrades: true, classColors: { a: 'bio' } };
		assert.deepEqual(normalizePrefs({}, fallback), fallback);
		assert.deepEqual(normalizePrefs({ class_colors: {} }, fallback).classColors, {});
		assert.deepEqual(normalizePrefs({ class_colors: { a: 'nope' } }, fallback).classColors, {});
	});
});

describe('device cache', () => {
	it('parsePrefs rejects other users, junk and non-objects', () => {
		assert.equal(parsePrefs(null, 'u1'), null);
		assert.equal(parsePrefs('nope', 'u1'), null);
		assert.equal(parsePrefs('7', 'u1'), null);
		assert.equal(parsePrefs(JSON.stringify({ userId: 'u2', blurGrades: true }), 'u1'), null);
		assert.deepEqual(
			parsePrefs(JSON.stringify({ userId: 'u1', blurGrades: true, classColors: { a: 'zzz', b: 'art' } }), 'u1'),
			{ blurGrades: true, classColors: { b: 'art' } }
		);
	});

	it('a persistent session writes to localStorage only', () => {
		const s = stores();
		writePrefs('u1', { blurGrades: true, classColors: { a: 'bio' } }, true, s);
		assert.notEqual(s.local.getItem(prefsKey('u1')), null);
		assert.equal(s.session.getItem(prefsKey('u1')), null);
		assert.deepEqual(readPrefs('u1', s), {
			prefs: { blurGrades: true, classColors: { a: 'bio' } },
			persistent: true
		});
	});

	it('a non-persistent session writes to sessionStorage only', () => {
		const s = stores();
		writePrefs('u1', { blurGrades: true, classColors: {} }, false, s);
		assert.equal(s.local.getItem(prefsKey('u1')), null);
		assert.notEqual(s.session.getItem(prefsKey('u1')), null);
		assert.equal(readPrefs('u1', s)?.persistent, false);
	});

	it('switching session kind moves the copy', () => {
		const s = stores();
		writePrefs('u1', defaultPrefs(), true, s);
		writePrefs('u1', defaultPrefs(), false, s);
		assert.equal(s.local.getItem(prefsKey('u1')), null);
		assert.notEqual(s.session.getItem(prefsKey('u1')), null);
	});

	it('never reads another user\'s cache', () => {
		const s = stores();
		writePrefs('u1', { blurGrades: true, classColors: {} }, true, s);
		assert.equal(readPrefs('u2', s), null);
	});

	it('clearAllPrefs removes every user\'s prefs from both storages and nothing else', () => {
		const s = stores();
		writePrefs('u1', defaultPrefs(), true, s);
		writePrefs('u2', defaultPrefs(), false, s);
		s.local.setItem('raven-sv-cache:u1', 'grades');
		clearAllPrefs(s);
		assert.equal(readPrefs('u1', s), null);
		assert.equal(readPrefs('u2', s), null);
		assert.equal(s.local.getItem('raven-sv-cache:u1'), 'grades');
	});

	it('blocked or missing storage never throws', () => {
		const blocked: PrefsStorage = {
			getItem() { throw new Error('blocked'); },
			setItem() { throw new Error('blocked'); },
			removeItem() { throw new Error('blocked'); },
			get length(): number { throw new Error('blocked'); },
			key() { throw new Error('blocked'); }
		};
		const s = { local: blocked, session: null };
		assert.doesNotThrow(() => writePrefs('u1', defaultPrefs(), true, s));
		assert.equal(readPrefs('u1', s), null);
		assert.doesNotThrow(() => clearAllPrefs(s));
	});
});
