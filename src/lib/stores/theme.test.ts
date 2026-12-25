import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { nextThemePreference } from './themeCycle.ts';

const __dirname = dirname(fileURLToPath(import.meta.url));
const initSource = readFileSync(join(__dirname, '../../../static/theme-init.js'), 'utf8');
const storeSource = readFileSync(join(__dirname, 'theme.svelte.ts'), 'utf8');

class FakeElement {
	attrs = new Map<string, string>();
	style = { colorScheme: '' };
	constructor(attrs: Record<string, string> = {}) {
		for (const [k, v] of Object.entries(attrs)) this.attrs.set(k, v);
	}
	setAttribute(name: string, value: string) {
		this.attrs.set(name, value);
	}
	removeAttribute(name: string) {
		this.attrs.delete(name);
	}
}

/** A page as app.html serves it, with the given saved settings. */
function page(saved: Record<string, string>) {
	const root = new FakeElement();
	const metas = [
		new FakeElement({ content: '#FDF8F8', media: '(prefers-color-scheme: light)' }),
		new FakeElement({ content: '#141313', media: '(prefers-color-scheme: dark)' })
	];
	const storage = new Map(Object.entries(saved));
	const localStorage = {
		getItem: (k: string) => storage.get(k) ?? null,
		setItem: (k: string, v: string) => void storage.set(k, v),
		removeItem: (k: string) => void storage.delete(k)
	};
	const document = { documentElement: root, querySelectorAll: () => metas };
	return {
		root,
		storage,
		localStorage,
		document,
		/** Each theme-color meta as [color, media query]. */
		themeColors: () => metas.map((m) => [m.attrs.get('content'), m.attrs.get('media')])
	};
}

function runInit(saved: Record<string, string>) {
	const p = page(saved);
	new Function('document', 'localStorage', initSource)(p.document, p.localStorage);
	return p;
}

interface Store {
	palette: string | null;
	setPalette(palette: 'blue' | 'green' | null): void;
	setTheme(pref: 'system' | 'light' | 'dark'): void;
	cycle(): void;
}

/** Runs theme.svelte.ts outside Svelte: the runes only hold their first value here. */
function loadStore(saved: Record<string, string>) {
	const p = page(saved);
	const code = stripTypeScriptTypes(storeSource)
		.replace(/^import .*$/m, '')
		.replace('export const themeStore =', 'return');
	const rune = (value: unknown) => value;
	const store = new Function('document', 'localStorage', 'window', 'nextThemePreference', '$state', '$derived', code)(
		p.document,
		p.localStorage,
		{},
		nextThemePreference,
		rune,
		rune
	) as Store;
	return { ...p, store };
}

const LIGHT = '(prefers-color-scheme: light)';
const DARK = '(prefers-color-scheme: dark)';

describe('theme-init.js', () => {
	it('changes nothing with no saved settings', () => {
		const p = runInit({});
		assert.equal(p.root.attrs.size, 0);
		assert.deepEqual(p.themeColors(), [
			['#FDF8F8', LIGHT],
			['#141313', DARK]
		]);
	});

	it('ignores a palette it does not know', () => {
		for (const bad of ['', 'red', 'Blue', 'default', '__proto__']) {
			const p = runInit({ 'raven-palette': bad, 'raven-theme': 'dark' });
			assert.equal(p.root.attrs.has('data-palette'), false, bad);
			assert.equal(p.themeColors()[0][0], '#141313', bad);
		}
	});

	it('applies the palette and its status bar color in system, light and dark', () => {
		for (const [palette, dark] of [
			['blue', '#0E151F'],
			['green', '#0C1811']
		]) {
			const system = runInit({ 'raven-palette': palette });
			assert.equal(system.root.attrs.get('data-palette'), palette);
			assert.equal(system.root.attrs.has('data-theme'), false);
			assert.deepEqual(system.themeColors(), [
				['#FDF8F8', LIGHT],
				[dark, DARK]
			]);
			for (const [theme, color] of [
				['light', '#FDF8F8'],
				['dark', dark]
			]) {
				const p = runInit({ 'raven-palette': palette, 'raven-theme': theme });
				assert.equal(p.root.attrs.get('data-theme'), theme);
				assert.deepEqual(p.themeColors(), [
					[color, undefined],
					[color, undefined]
				]);
			}
		}
	});
});

describe('themeStore palette', () => {
	it('reads only blue or green from storage', () => {
		assert.equal(loadStore({ 'raven-palette': 'green' }).store.palette, 'green');
		assert.equal(loadStore({ 'raven-palette': 'red' }).store.palette, null);
		assert.equal(loadStore({}).store.palette, null);
	});

	it('sets, saves and clears the palette with its status bar color', () => {
		const p = loadStore({});
		p.store.setPalette('blue');
		assert.equal(p.store.palette, 'blue');
		assert.equal(p.root.attrs.get('data-palette'), 'blue');
		assert.equal(p.storage.get('raven-palette'), 'blue');
		assert.deepEqual(p.themeColors(), [
			['#FDF8F8', LIGHT],
			['#0E151F', DARK]
		]);

		p.store.setPalette(null);
		assert.equal(p.store.palette, null);
		assert.equal(p.root.attrs.has('data-palette'), false);
		assert.equal(p.storage.has('raven-palette'), false);
		assert.deepEqual(p.themeColors(), [
			['#FDF8F8', LIGHT],
			['#141313', DARK]
		]);
	});

	it('keeps the palette through theme switches', () => {
		const p = loadStore({ 'raven-palette': 'green' });
		p.store.setTheme('dark');
		assert.equal(p.root.attrs.get('data-palette'), 'green');
		assert.deepEqual(p.themeColors()[0], ['#0C1811', undefined]);
		p.store.setTheme('system');
		assert.deepEqual(p.themeColors(), [
			['#FDF8F8', LIGHT],
			['#0C1811', DARK]
		]);
		p.store.cycle();
		assert.equal(p.root.attrs.get('data-theme'), 'dark');
		assert.deepEqual(p.themeColors()[1], ['#0C1811', undefined]);
	});
});
