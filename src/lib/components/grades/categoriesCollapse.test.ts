import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
	CATEGORIES_COLLAPSED_KEY,
	readCategoriesCollapsed,
	readCategoriesPreference,
	resolveCategoriesCollapsed,
	writeCategoriesCollapsed
} from './categoriesCollapse.ts';

function memoryStorage(initial: Record<string, string> = {}): Storage {
	const map = new Map<string, string>(Object.entries(initial));
	return {
		get length() {
			return map.size;
		},
		clear() {
			map.clear();
		},
		getItem(key: string) {
			return map.get(key) ?? null;
		},
		key(index: number) {
			return Array.from(map.keys())[index] ?? null;
		},
		removeItem(key: string) {
			map.delete(key);
		},
		setItem(key: string, value: string) {
			map.set(key, String(value));
		}
	};
}

function throwingStorage(): Storage {
	return {
		get length() {
			return 0;
		},
		clear() {
			throw new Error('blocked');
		},
		getItem() {
			throw new Error('blocked');
		},
		key() {
			return null;
		},
		removeItem() {
			throw new Error('blocked');
		},
		setItem() {
			throw new Error('blocked');
		}
	};
}

describe('categoriesCollapse', () => {
	it('defaults to collapsed (true) when unset or storage is null', () => {
		assert.equal(readCategoriesCollapsed(memoryStorage()), true);
		assert.equal(readCategoriesCollapsed(null), true);
	});

	it('persists collapsed and expanded states under the expected key', () => {
		const store = memoryStorage();
		writeCategoriesCollapsed(true, store);
		assert.equal(store.getItem(CATEGORIES_COLLAPSED_KEY), '1');
		assert.equal(readCategoriesCollapsed(store), true);

		writeCategoriesCollapsed(false, store);
		assert.equal(store.getItem(CATEGORIES_COLLAPSED_KEY), '0');
		assert.equal(readCategoriesCollapsed(store), false);
	});

	it('treats unknown stored values as collapsed (true)', () => {
		const store = memoryStorage({ [CATEGORIES_COLLAPSED_KEY]: 'true' });
		assert.equal(readCategoriesCollapsed(store), true);
	});

	it('tells a saved choice apart from none', () => {
		const store = memoryStorage();
		assert.equal(readCategoriesPreference(store), null);
		assert.equal(readCategoriesPreference(null), null);
		assert.equal(readCategoriesPreference(throwingStorage()), null);
		assert.equal(readCategoriesPreference(memoryStorage({ [CATEGORIES_COLLAPSED_KEY]: 'true' })), null);
		writeCategoriesCollapsed(true, store);
		assert.equal(readCategoriesPreference(store), true);
		writeCategoriesCollapsed(false, store);
		assert.equal(readCategoriesPreference(store), false);
	});

	it('only expands by default where asked, and never over a saved choice', () => {
		assert.equal(resolveCategoriesCollapsed(null), true);
		assert.equal(resolveCategoriesCollapsed(null, false), true);
		assert.equal(resolveCategoriesCollapsed(null, true), false);
		assert.equal(resolveCategoriesCollapsed(true, true), true);
		assert.equal(resolveCategoriesCollapsed(false, false), false);
	});

	it('swallows storage access errors gracefully', () => {
		const store = throwingStorage();
		assert.equal(readCategoriesCollapsed(store), true);
		assert.doesNotThrow(() => writeCategoriesCollapsed(true, store));
		assert.doesNotThrow(() => writeCategoriesCollapsed(true, null));
	});
});
