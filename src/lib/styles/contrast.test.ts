import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const tokensCss = readFileSync(join(__dirname, 'tokens.css'), 'utf8');
const themeInitJs = readFileSync(join(__dirname, '../../../static/theme-init.js'), 'utf8');
const themeStoreTs = readFileSync(join(__dirname, '../stores/theme.svelte.ts'), 'utf8');

function parseCustomProps(block: string): Record<string, string> {
	const props: Record<string, string> = {};
	for (const match of block.matchAll(/(--[a-z0-9-]+)\s*:\s*([^;]+);/gi)) {
		props[match[1]] = match[2].trim();
	}
	return props;
}

function extractBlock(css: string, selectorPattern: RegExp): string {
	const match = css.match(selectorPattern);
	assert.ok(match && match[1], `Could not find block matching ${selectorPattern}`);
	return match[1];
}

const lightBlock = extractBlock(tokensCss, /:root\s*\{([\s\S]*?)\n\}/);
const darkMediaBlock = extractBlock(
	tokensCss,
	/@media\s*\(prefers-color-scheme:\s*dark\)\s*\{\s*:root:not\(\[data-theme='light'\]\)\s*\{([\s\S]*?)\n\t\}\s*\n\}/
);
const darkAttrBlock = extractBlock(tokensCss, /:root\[data-theme='dark'\]\s*\{([\s\S]*?)\n\}/);

const lightRaw = parseCustomProps(lightBlock);
const darkMediaRaw = parseCustomProps(darkMediaBlock);
const darkAttrRaw = parseCustomProps(darkAttrBlock);

type Tokens = Record<string, string>;
type Mode = 'light' | 'dark';

interface Palette {
	name: string;
	/** What the palette's light block sets (only the Raven mark for blue); the default palette's light block is the base itself. */
	lightRaw: Tokens;
	darkMediaRaw: Tokens;
	darkAttrRaw: Tokens;
	/** Every token as the browser resolves it: base light, base dark, palette light, palette dark. */
	light: Tokens;
	dark: Tokens;
}

function readPalette(name: 'blue' | 'green'): Palette {
	const root = `:root\\[data-palette='${name}'\\]`;
	const paletteLight = parseCustomProps(extractBlock(tokensCss, new RegExp(`${root}\\s*\\{([\\s\\S]*?)\\n\\}`)));
	const paletteDarkMedia = parseCustomProps(
		extractBlock(
			tokensCss,
			new RegExp(
				`@media\\s*\\(prefers-color-scheme:\\s*dark\\)\\s*\\{\\s*${root}:not\\(\\[data-theme='light'\\]\\)\\s*\\{([\\s\\S]*?)\\n\\t\\}\\s*\\n\\}`
			)
		)
	);
	const paletteDarkAttr = parseCustomProps(
		extractBlock(tokensCss, new RegExp(`${root}\\[data-theme='dark'\\]\\s*\\{([\\s\\S]*?)\\n\\}`))
	);
	return {
		name,
		lightRaw: paletteLight,
		darkMediaRaw: paletteDarkMedia,
		darkAttrRaw: paletteDarkAttr,
		light: { ...lightRaw, ...paletteLight },
		dark: { ...lightRaw, ...darkAttrRaw, ...paletteLight, ...paletteDarkAttr }
	};
}

const DEFAULT_PALETTE: Palette = {
	name: 'default',
	lightRaw,
	darkMediaRaw,
	darkAttrRaw,
	light: { ...lightRaw },
	dark: { ...lightRaw, ...darkAttrRaw }
};
const COLOR_PALETTES: readonly Palette[] = [readPalette('blue'), readPalette('green')];
const ALL_PALETTES: readonly Palette[] = [DEFAULT_PALETTE, ...COLOR_PALETTES];

function resolveToken(theme: Record<string, string>, name: string): string {
	let value = theme[name];
	assert.ok(value, `Missing token ${name}`);
	const seen = new Set<string>();
	while (value.startsWith('var(')) {
		assert.ok(!seen.has(value), `Circular reference for ${name}: ${value}`);
		seen.add(value);
		const inner = value.match(/^var\((--[a-z0-9-]+)\)$/i);
		assert.ok(inner, `Unsupported var() syntax for ${name}: ${value}`);
		value = theme[inner[1]];
		assert.ok(value, `Missing referenced token ${inner[1]} from ${name}`);
	}
	return value;
}

function hexToRgb(hex: string): [number, number, number] {
	const normalized = hex.replace('#', '');
	assert.match(normalized, /^[0-9a-f]{6}$/i, `Expected 6-digit hex color, got ${hex}`);
	return [
		Number.parseInt(normalized.slice(0, 2), 16),
		Number.parseInt(normalized.slice(2, 4), 16),
		Number.parseInt(normalized.slice(4, 6), 16)
	];
}

function relativeLuminance(hex: string): number {
	const [r, g, b] = hexToRgb(hex).map((channel) => {
		const c = channel / 255;
		return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
	});
	return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function wcagContrast(fg: string, bg: string): number {
	const l1 = relativeLuminance(fg);
	const l2 = relativeLuminance(bg);
	return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}

/** APCA-W3 0.0.98G-4g contrast (SAPC) in Lc units. */
function apcaContrast(fg: string, bg: string): number {
	const linearize = (channel: number) => Math.pow(channel / 255, 2.4);
	const [tr, tg, tb] = hexToRgb(fg).map(linearize);
	const [br, bgC, bb] = hexToRgb(bg).map(linearize);

	let yTxt = 0.2126729 * tr + 0.7151522 * tg + 0.072175 * tb;
	let yBg = 0.2126729 * br + 0.7151522 * bgC + 0.072175 * bb;

	const blkThrs = 0.022;
	const blkClmp = 1.414;
	if (yTxt <= blkThrs) yTxt += Math.pow(blkThrs - yTxt, blkClmp);
	if (yBg <= blkThrs) yBg += Math.pow(blkThrs - yBg, blkClmp);
	if (Math.abs(yBg - yTxt) < 0.0005) return 0;

	if (yBg > yTxt) {
		const sapc = (Math.pow(yBg, 0.56) - Math.pow(yTxt, 0.57)) * 1.14;
		return sapc < 0.1 ? 0 : (sapc - 0.027) * 100;
	}
	const sapc = (Math.pow(yBg, 0.65) - Math.pow(yTxt, 0.62)) * 1.14;
	return sapc > -0.1 ? 0 : (sapc + 0.027) * 100;
}

/** Perceptual distance between two colors (Euclidean in OKLab). */
function deltaEOk(a: string, b: string): number {
	const toOklab = (hex: string): [number, number, number] => {
		const [r, g, b] = hexToRgb(hex).map((channel) => {
			const c = channel / 255;
			return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
		});
		const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
		const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
		const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
		return [
			0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
			1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
			0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s
		];
	};
	const [l1, a1, b1] = toOklab(a);
	const [l2, a2, b2] = toOklab(b);
	return Math.hypot(l1 - l2, a1 - a2, b1 - b2);
}

/** The THEME_COLORS map as written in theme-init.js or theme.svelte.ts. */
function readThemeColors(source: string): Record<string, Record<Mode, string>> {
	const map = extractBlock(source, /THEME_COLORS[^=]*=\s*\{([\s\S]*?)\n\s*\};/);
	const colors: Record<string, Record<Mode, string>> = {};
	for (const m of map.matchAll(/(\w+):\s*\{\s*light:\s*'([^']+)',\s*dark:\s*'([^']+)'\s*\}/g)) {
		colors[m[1]] = { light: m[2], dark: m[3] };
	}
	return colors;
}

const TEXT_PAIRS: ReadonlyArray<[string, string]> = [
	['--color-on-background', '--color-background'],
	['--color-on-surface', '--color-surface'],
	['--color-on-surface', '--color-card'],
	['--color-on-surface', '--color-popover'],
	['--color-on-surface', '--color-surface-container-highest'],
	['--color-on-surface', '--color-surface-variant'],
	['--color-on-primary', '--color-primary'],
	['--color-on-primary-container', '--color-primary-container'],
	['--color-on-secondary', '--color-secondary'],
	['--color-on-secondary-container', '--color-secondary-container'],
	['--color-on-tertiary', '--color-tertiary'],
	['--color-on-tertiary-container', '--color-tertiary-container'],
	['--color-on-error', '--color-error'],
	['--color-on-error-container', '--color-error-container'],
	['--color-primary', '--color-background'],
	['--color-primary', '--color-card'],
	['--color-error', '--color-background'],
	['--color-error', '--color-card'],
	['--color-inverse-on-surface', '--color-inverse-surface'],
	['--color-inverse-primary', '--color-inverse-surface'],
	['--color-class-bio', '--color-background'],
	['--color-class-bio', '--color-card'],
	['--color-class-history', '--color-background'],
	['--color-class-history', '--color-card'],
	['--color-class-math', '--color-background'],
	['--color-class-math', '--color-card'],
	['--color-class-art', '--color-background'],
	['--color-class-art', '--color-card'],
	['--color-class-english', '--color-background'],
	['--color-class-english', '--color-card'],
	['--color-class-teal', '--color-background'],
	['--color-class-teal', '--color-card'],
	['--color-class-amber', '--color-background'],
	['--color-class-amber', '--color-card'],
	['--color-class-slate', '--color-background'],
	['--color-class-slate', '--color-card']
];

const MUTED_TEXT_PAIRS: ReadonlyArray<[string, string]> = [
	['--color-on-surface-variant', '--color-background'],
	['--color-on-surface-variant', '--color-card'],
	['--color-on-surface-variant', '--color-popover'],
	['--color-on-surface-variant', '--color-surface-container'],
	['--color-on-surface-variant', '--color-surface-container-high'],
	['--color-on-surface-variant', '--color-surface-container-highest'],
	['--color-on-surface-variant', '--color-surface-variant']
];

const DELTA_TEXT_PAIRS: ReadonlyArray<[string, string]> = [
	['--color-delta-up', '--color-background'],
	['--color-delta-up', '--color-card'],
	['--color-delta-down', '--color-background'],
	['--color-delta-down', '--color-card']
];

const UI_OUTLINE_PAIRS: ReadonlyArray<[string, string]> = [
	['--color-outline', '--color-background'],
	['--color-outline', '--color-card'],
	['--color-outline', '--color-surface-container-low'],
	['--color-warn', '--color-background'],
	['--color-warn', '--color-card'],
	['--color-warn', '--color-popover'],
	['--color-warn', '--color-surface-container-low']
];

/** Raven's accents. Blue keeps them all in both modes; light green may move only these and its delta (owner rules). */
const ACCENT_TOKENS: readonly string[] = [
	'--color-primary',
	'--color-on-primary',
	'--color-primary-container',
	'--color-on-primary-container',
	'--color-secondary',
	'--color-on-secondary',
	'--color-secondary-container',
	'--color-on-secondary-container',
	'--color-inverse-primary'
];
const GREEN_DELTA_TOKENS: readonly string[] = ['--color-delta-up', '--color-delta-up-bg'];

const CLASS_TOKENS = Object.keys(lightRaw).filter((name) => name.startsWith('--color-class-'));

/** Below this, two colors stop reading as different at marker and icon sizes. */
const MIN_DELTA_E = 0.06;

describe('tokens.css contrast and theme invariants', () => {
	for (const palette of ALL_PALETTES) {
		it(`keeps prefers-color-scheme dark and [data-theme=dark] identical in the ${palette.name} palette`, () => {
			assert.ok(Object.keys(palette.darkAttrRaw).length > 0);
			assert.deepEqual(palette.darkMediaRaw, palette.darkAttrRaw);
		});

		it(`steps dark surface containers strictly lighter as elevation rises in the ${palette.name} palette`, () => {
			const order = [
				'--color-surface-container-lowest',
				'--color-background',
				'--color-surface-container-low',
				'--color-surface-container',
				'--color-surface-container-high',
				'--color-surface-container-highest'
			];
			for (let i = 1; i < order.length; i++) {
				const lower = relativeLuminance(resolveToken(palette.dark, order[i - 1]));
				const higher = relativeLuminance(resolveToken(palette.dark, order[i]));
				assert.ok(
					higher > lower,
					`Expected ${order[i]} (${higher.toFixed(4)}) to be lighter than ${order[i - 1]} (${lower.toFixed(4)})`
				);
			}
		});

		it(`steps light surface containers strictly darker below the card in the ${palette.name} palette`, () => {
			assert.equal(
				resolveToken(palette.light, '--color-card'),
				resolveToken(palette.light, '--color-surface-container-lowest')
			);
			const order = [
				'--color-card',
				'--color-background',
				'--color-surface-container-low',
				'--color-surface-container',
				'--color-surface-container-high',
				'--color-surface-container-highest'
			];
			for (let i = 1; i < order.length; i++) {
				const lighter = relativeLuminance(resolveToken(palette.light, order[i - 1]));
				const darker = relativeLuminance(resolveToken(palette.light, order[i]));
				assert.ok(
					darker < lighter,
					`Expected ${order[i]} (${darker.toFixed(4)}) to be darker than ${order[i - 1]} (${lighter.toFixed(4)})`
				);
			}
		});

		it(`matches the theme-color maps to --color-background in the ${palette.name} palette`, () => {
			for (const [file, source] of [
				['theme-init.js', themeInitJs],
				['theme.svelte.ts', themeStoreTs]
			] as const) {
				const colors = readThemeColors(source);
				assert.deepEqual(
					Object.keys(colors),
					ALL_PALETTES.map((p) => p.name),
					`${file} palettes`
				);
				assert.deepEqual(
					colors[palette.name],
					{
						light: resolveToken(palette.light, '--color-background'),
						dark: resolveToken(palette.dark, '--color-background')
					},
					file
				);
			}
		});
	}

	for (const palette of COLOR_PALETTES) {
		it(`redefines every light ${palette.name} token in both dark blocks`, () => {
			for (const key of Object.keys(palette.lightRaw)) {
				assert.ok(key in palette.darkMediaRaw, `${key} leaks its light value into system dark`);
				assert.ok(key in palette.darkAttrRaw, `${key} leaks its light value into explicit dark`);
			}
		});

		it(`keeps surfaces, ink and outlines neutral in light ${palette.name}`, () => {
			const allowed = palette.name === 'green' ? [...ACCENT_TOKENS, ...GREEN_DELTA_TOKENS] : ['--color-brand-mark'];
			assert.deepEqual(Object.keys(palette.lightRaw).sort(), [...allowed].sort());
			for (const name of Object.keys(lightRaw)) {
				if (!allowed.includes(name)) assert.equal(palette.light[name], lightRaw[name], name);
			}
		});
	}

	it("keeps Raven's own accents in blue, light and dark", () => {
		const blue = COLOR_PALETTES[0];
		assert.equal(blue.name, 'blue');
		for (const name of ACCENT_TOKENS) {
			assert.equal(blue.light[name], DEFAULT_PALETTE.light[name], `light ${name}`);
			assert.equal(blue.dark[name], DEFAULT_PALETTE.dark[name], `dark ${name}`);
		}
	});

	// Green only: blue keeps Raven's existing accent, which sits close to the slate and math class colors.
	for (const mode of ['light', 'dark'] as const) {
		it(`keeps the green accent apart from class colors and delta-up in ${mode} mode`, () => {
			const theme = COLOR_PALETTES[1][mode];
			const primary = resolveToken(theme, '--color-primary');
			assert.equal(CLASS_TOKENS.length, 8);
			for (const name of [...CLASS_TOKENS, '--color-delta-up']) {
				const other = resolveToken(theme, name);
				const distance = deltaEOk(primary, other);
				assert.ok(
					distance >= MIN_DELTA_E,
					`green ${mode}: --color-primary (${primary}) vs ${name} (${other}) is ΔE_OK ${distance.toFixed(3)} (< ${MIN_DELTA_E})`
				);
			}
		});
	}

	for (const [label, theme] of ALL_PALETTES.flatMap((p) => [
		[`${p.name} light`, p.light] as const,
		[`${p.name} dark`, p.dark] as const
	])) {
		it(`meets WCAG 2.2 AA (>= 4.5:1) for all text, class and delta pairs in ${label} mode`, () => {
			for (const [fgKey, bgKey] of [...TEXT_PAIRS, ...MUTED_TEXT_PAIRS, ...DELTA_TEXT_PAIRS]) {
				const fg = resolveToken(theme, fgKey);
				const bg = resolveToken(theme, bgKey);
				const ratio = wcagContrast(fg, bg);
				assert.ok(
					ratio >= 4.5,
					`${label}: ${fgKey} (${fg}) on ${bgKey} (${bg}) is ${ratio.toFixed(2)}:1 (< 4.5:1)`
				);
			}
		});

		it(`keeps the Raven mark >= 4.5:1 on cards and the page in ${label} mode`, () => {
			const mark = resolveToken(theme, '--color-brand-mark');
			for (const bgKey of ['--color-card', '--color-background']) {
				const bg = resolveToken(theme, bgKey);
				const ratio = wcagContrast(mark, bg);
				assert.ok(
					ratio >= 4.5,
					`${label}: --color-brand-mark (${mark}) on ${bgKey} (${bg}) is ${ratio.toFixed(2)}:1 (< 4.5:1)`
				);
			}
		});

		it(`meets APCA |Lc| >= 60 for muted text pairs in ${label} mode`, () => {
			for (const [fgKey, bgKey] of MUTED_TEXT_PAIRS) {
				const fg = resolveToken(theme, fgKey);
				const bg = resolveToken(theme, bgKey);
				const lc = Math.abs(apcaContrast(fg, bg));
				assert.ok(
					lc >= 60,
					`${label}: ${fgKey} (${fg}) on ${bgKey} (${bg}) is Lc ${lc.toFixed(1)} (< 60)`
				);
			}
		});

		it(`meets WCAG 2.2 non-text UI contrast (>= 3.0:1) for outline tokens in ${label} mode`, () => {
			for (const [fgKey, bgKey] of UI_OUTLINE_PAIRS) {
				const fg = resolveToken(theme, fgKey);
				const bg = resolveToken(theme, bgKey);
				const ratio = wcagContrast(fg, bg);
				assert.ok(
					ratio >= 3.0,
					`${label}: ${fgKey} (${fg}) on ${bgKey} (${bg}) is ${ratio.toFixed(2)}:1 (< 3.0:1)`
				);
			}
		});
	}

	it('draws card borders clearer than hairlines, with a card shadow, in every palette', () => {
		for (const palette of ALL_PALETTES) {
			for (const mode of ['light', 'dark'] as const) {
				const theme = palette[mode];
				const card = resolveToken(theme, '--color-card');
				const border = wcagContrast(resolveToken(theme, '--color-card-border'), card);
				const hairline = wcagContrast(resolveToken(theme, '--color-outline-variant'), card);
				assert.ok(
					border > hairline,
					`${palette.name} ${mode}: card border ${border.toFixed(2)}:1 vs hairline ${hairline.toFixed(2)}:1`
				);
			}
			for (const raw of [palette.darkMediaRaw, palette.darkAttrRaw]) {
				assert.ok(raw['--shadow-card'] && raw['--color-card-border'], `${palette.name} dark card tokens`);
			}
		}
		assert.ok(lightRaw['--shadow-card']);
	});

	it('keeps motion durations calm but bounded, with exits shorter than entrances', () => {
		const parseMs = (name: string) => {
			const match = resolveToken(DEFAULT_PALETTE.light, name).match(/^(\d+)ms$/);
			assert.ok(match, `Expected ms duration for ${name}`);
			return Number.parseInt(match[1], 10);
		};
		const state = parseMs('--duration-state');
		const exit = parseMs('--duration-exit');
		const enter = parseMs('--duration-enter');
		assert.ok(state <= 300, `--duration-state (${state}ms) exceeds 300ms`);
		assert.ok(exit <= 300, `--duration-exit (${exit}ms) exceeds 300ms`);
		assert.ok(enter <= 400, `--duration-enter (${enter}ms) exceeds 400ms`);
		assert.ok(exit < enter, `Expected --duration-exit (${exit}ms) < --duration-enter (${enter}ms)`);
	});
});
