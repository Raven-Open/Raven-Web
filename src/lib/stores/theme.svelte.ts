export type ThemeMode = 'light' | 'dark';
export type ThemePreference = 'system' | ThemeMode;

const STORAGE_KEY = 'raven-theme';

function readInitialPreference(): ThemePreference {
	if (typeof window === 'undefined') return 'system';
	try {
		const saved = localStorage.getItem(STORAGE_KEY);
		if (saved === 'light' || saved === 'dark') {
			return saved;
		}
	} catch {
		// Ignore storage access errors
	}
	return 'system';
}

function readSystemDark(): boolean {
	if (typeof window === 'undefined' || !window.matchMedia) return false;
	return window.matchMedia('(prefers-color-scheme: dark)').matches;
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
	preference = $state<ThemePreference>(readInitialPreference());
	private systemDark = $state<boolean>(readSystemDark());

	readonly resolved = $derived<ThemeMode>(
		this.preference === 'system' ? (this.systemDark ? 'dark' : 'light') : this.preference
	);

	constructor() {
		applyThemeToDocument(this.preference);
		if (typeof window !== 'undefined' && window.matchMedia) {
			const mq = window.matchMedia('(prefers-color-scheme: dark)');
			const onChange = (e: MediaQueryListEvent) => {
				this.systemDark = e.matches;
			};
			mq.addEventListener?.('change', onChange);
		}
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

	/** Flips between light and dark, overriding the system default once toggled. */
	toggle(): void {
		this.setTheme(this.resolved === 'dark' ? 'light' : 'dark');
	}
}

export const themeStore = new ThemeStore();
