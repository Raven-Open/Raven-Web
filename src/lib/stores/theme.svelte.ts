import { nextThemePreference, type ThemeMode, type ThemePreference } from './themeCycle';

export type { ThemeMode, ThemePreference };

/** The accent palette on `<html data-palette>`; null is the default look. */
export type ThemePalette = 'blue' | 'green' | null;

const STORAGE_KEY = 'raven-theme';
const PALETTE_STORAGE_KEY = 'raven-palette';

/** Each palette's --color-background in tokens.css; static/theme-init.js has the same map. */
const THEME_COLORS: Record<'default' | 'blue' | 'green', Record<ThemeMode, string>> = {
	default: { light: '#FDF8F8', dark: '#141313' },
	blue: { light: '#FDF8F8', dark: '#0E151F' },
	green: { light: '#FDF8F8', dark: '#111613' }
};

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

function readInitialPalette(): ThemePalette {
	if (typeof window === 'undefined') return null;
	try {
		const saved = localStorage.getItem(PALETTE_STORAGE_KEY);
		if (saved === 'blue' || saved === 'green') {
			return saved;
		}
	} catch {
		// Ignore storage access errors
	}
	return null;
}

function readSystemDark(): boolean {
	if (typeof window === 'undefined' || !window.matchMedia) return false;
	return window.matchMedia('(prefers-color-scheme: dark)').matches;
}

function applyThemeToDocument(pref: ThemePreference, palette: ThemePalette): void {
	if (typeof document === 'undefined') return;
	const root = document.documentElement;
	if (pref === 'system') {
		root.removeAttribute('data-theme');
		root.style.colorScheme = 'light dark';
	} else {
		root.setAttribute('data-theme', pref);
		root.style.colorScheme = pref;
	}
	if (palette) {
		root.setAttribute('data-palette', palette);
	} else {
		root.removeAttribute('data-palette');
	}
	syncThemeColor(pref, palette);
}

/** Keeps the phone status bar on the app's surface after an in-app theme or palette switch (DESIGN.md §11). */
function syncThemeColor(pref: ThemePreference, palette: ThemePalette): void {
	const colors = THEME_COLORS[palette ?? 'default'];
	const metas = document.querySelectorAll('meta[name="theme-color"]');
	if (pref === 'system') {
		// Back to following the OS: the light meta and the dark meta each carry their own media query.
		metas.forEach((meta, i) => {
			const dark = i === 1;
			meta.setAttribute('content', dark ? colors.dark : colors.light);
			meta.setAttribute('media', `(prefers-color-scheme: ${dark ? 'dark' : 'light'})`);
		});
		return;
	}
	for (const meta of metas) {
		meta.setAttribute('content', colors[pref]);
		// An explicit choice beats the OS scheme the media query would follow.
		meta.removeAttribute('media');
	}
}

class ThemeStore {
	preference = $state<ThemePreference>(readInitialPreference());
	palette = $state<ThemePalette>(readInitialPalette());
	private systemDark = $state<boolean>(readSystemDark());

	readonly resolved = $derived<ThemeMode>(
		this.preference === 'system' ? (this.systemDark ? 'dark' : 'light') : this.preference
	);

	constructor() {
		applyThemeToDocument(this.preference, this.palette);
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
		applyThemeToDocument(pref, this.palette);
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

	setPalette(palette: ThemePalette): void {
		this.palette = palette;
		applyThemeToDocument(this.preference, palette);
		if (typeof window !== 'undefined') {
			try {
				if (palette === null) {
					localStorage.removeItem(PALETTE_STORAGE_KEY);
				} else {
					localStorage.setItem(PALETTE_STORAGE_KEY, palette);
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
