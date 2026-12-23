import { nextThemePreference, type ThemeMode, type ThemePreference } from './themeCycle';

export type { ThemeMode, ThemePreference };

const STORAGE_KEY = 'raven-theme';
const THEME_COLOR_LIGHT = '#FDF8F8';
const THEME_COLOR_DARK = '#141313';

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
		root.style.colorScheme = 'light dark';
	} else {
		root.setAttribute('data-theme', pref);
		root.style.colorScheme = pref;
	}
	syncThemeColor(pref);
}

/** Keeps the phone status bar on the app's surface after an in-app theme switch (DESIGN.md §11). */
function syncThemeColor(pref: ThemePreference): void {
	const metas = document.querySelectorAll('meta[name="theme-color"]');
	if (pref === 'system') {
		// Back to following the OS: the light meta and the dark meta each carry their own media query.
		metas.forEach((meta, i) => {
			const dark = i === 1;
			meta.setAttribute('content', dark ? THEME_COLOR_DARK : THEME_COLOR_LIGHT);
			meta.setAttribute('media', `(prefers-color-scheme: ${dark ? 'dark' : 'light'})`);
		});
		return;
	}
	for (const meta of metas) {
		meta.setAttribute('content', pref === 'dark' ? THEME_COLOR_DARK : THEME_COLOR_LIGHT);
		// An explicit choice beats the OS scheme the media query would follow.
		meta.removeAttribute('media');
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

	/** Whether System currently looks dark. */
	get systemIsDark(): boolean {
		return this.systemDark;
	}

	/** Header toggle: System → opposite of the system look → the system look → System, so every choice is reachable. */
	cycle(): void {
		this.setTheme(nextThemePreference(this.preference, this.systemDark));
	}
}

export const themeStore = new ThemeStore();
