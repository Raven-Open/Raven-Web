import {
	clearAllIgnored,
	ignoredStorageKey,
	readIgnoredIds,
	writeIgnoredIds
} from '$lib/due/ignored';

class IgnoredDueStore {
	ids = $state<Set<string>>(new Set());
	#userId: string | null = null;

	constructor() {
		if (typeof window === 'undefined') return;
		window.addEventListener('storage', (event) => {
			if (!this.#userId) return;
			if (event.key === null || event.key === ignoredStorageKey(this.#userId)) {
				this.ids = readIgnoredIds(this.#userId);
			}
		});
	}

	syncUser(userId: string | null): void {
		if (userId === this.#userId) return;
		this.#userId = userId;
		this.ids = userId ? readIgnoredIds(userId) : new Set();
	}

	ignore(id: string): void {
		if (!id || this.ids.has(id)) return;
		const next = new Set(this.ids);
		next.add(id);
		this.ids = next;
		if (this.#userId) {
			writeIgnoredIds(this.#userId, next);
		}
	}

	restore(id: string): void {
		if (!id || !this.ids.has(id)) return;
		const next = new Set(this.ids);
		next.delete(id);
		this.ids = next;
		if (this.#userId) {
			writeIgnoredIds(this.#userId, next);
		}
	}

	isIgnored(id: string): boolean {
		return this.ids.has(id);
	}

	reset(): void {
		clearAllIgnored();
		this.#userId = null;
		this.ids = new Set();
	}
}

export const ignoredDueStore = new IgnoredDueStore();
