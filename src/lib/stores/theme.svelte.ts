export type ThemePreference = 'system' | 'light' | 'dark';

const STORAGE_KEY = 'raven-theme';

function readInitialTheme(): ThemePreference {
	if (typeof window === 'undefined') return 'system';
	try {
		const saved = localStorage.getItem(STORAGE_KEY);
		if (saved === 'light' || saved === 'dark' || saved === 'system') {
			return saved;
		}
	} catch {
		// Ignore storage access errors
	}
	return 'system';
}

function applyThemeToDocument(pref: ThemePreference): void {
	if (typeof document === 'undefined') return;
	const root = document.documentElement;
	if (pref === 'system') {
		root.removeAttribute('data-theme');
	} else {
		root.setAttribute('data-theme', pref);
	}
}

class ThemeStore {
	preference = $state<ThemePreference>(readInitialTheme());

	constructor() {
		applyThemeToDocument(this.preference);
	}

	setTheme(pref: ThemePreference): void {
		this.preference = pref;
		applyThemeToDocument(pref);
		if (typeof window !== 'undefined') {
			try {
				if (pref === 'system') {
					localStorage.removeItem(STORAGE_KEY);
				} else {
					localStorage.setItem(STORAGE_KEY, pref);
				}
			} catch {
				// Ignore storage access errors
			}
		}
	}
}

export const themeStore = new ThemeStore();
