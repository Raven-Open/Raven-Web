import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
	CATEGORIES_COLLAPSED_KEY,
	readCategoriesCollapsed,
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
	it('defaults to expanded (false) when unset or storage is null', () => {
		assert.equal(readCategoriesCollapsed(memoryStorage()), false);
		assert.equal(readCategoriesCollapsed(null), false);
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

	it('treats unknown stored values as expanded (false)', () => {
		const store = memoryStorage({ [CATEGORIES_COLLAPSED_KEY]: 'true' });
		assert.equal(readCategoriesCollapsed(store), false);
	});

	it('swallows storage access errors gracefully', () => {
		const store = throwingStorage();
		assert.equal(readCategoriesCollapsed(store), false);
		assert.doesNotThrow(() => writeCategoriesCollapsed(true, store));
		assert.doesNotThrow(() => writeCategoriesCollapsed(true, null));
	});
});
