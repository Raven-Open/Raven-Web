import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const tokensCss = readFileSync(join(__dirname, 'tokens.css'), 'utf8');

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

const lightTheme: Record<string, string> = { ...lightRaw };
const darkTheme: Record<string, string> = { ...lightRaw, ...darkAttrRaw };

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

const UI_OUTLINE_PAIRS: ReadonlyArray<[string, string]> = [
	['--color-outline', '--color-background'],
	['--color-outline', '--color-card'],
	['--color-outline', '--color-surface-container-low'],
	['--color-warn', '--color-background'],
	['--color-warn', '--color-card'],
	['--color-warn', '--color-popover'],
	['--color-warn', '--color-surface-container-low']
];

describe('tokens.css contrast and theme invariants', () => {
	it('keeps prefers-color-scheme dark and [data-theme=dark] palettes identical', () => {
		assert.deepEqual(darkMediaRaw, darkAttrRaw);
	});

	it('steps dark surface containers strictly lighter as elevation rises', () => {
		const order = [
			'--color-surface-container-lowest',
			'--color-background',
			'--color-surface-container-low',
			'--color-surface-container',
			'--color-surface-container-high',
			'--color-surface-container-highest'
		];
		for (let i = 1; i < order.length; i++) {
			const lower = relativeLuminance(resolveToken(darkTheme, order[i - 1]));
			const higher = relativeLuminance(resolveToken(darkTheme, order[i]));
			assert.ok(
				higher > lower,
				`Expected ${order[i]} (${higher.toFixed(4)}) to be lighter than ${order[i - 1]} (${lower.toFixed(4)})`
			);
		}
	});

	for (const [label, theme] of [
		['light', lightTheme],
		['dark', darkTheme]
	] as const) {
		it(`meets WCAG 2.2 AA (>= 4.5:1) for all text and class pairs in ${label} mode`, () => {
			for (const [fgKey, bgKey] of [...TEXT_PAIRS, ...MUTED_TEXT_PAIRS]) {
				const fg = resolveToken(theme, fgKey);
				const bg = resolveToken(theme, bgKey);
				const ratio = wcagContrast(fg, bg);
				assert.ok(
					ratio >= 4.5,
					`${label}: ${fgKey} (${fg}) on ${bgKey} (${bg}) is ${ratio.toFixed(2)}:1 (< 4.5:1)`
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

	it('keeps motion durations within DESIGN.md §7 bounds', () => {
		const parseMs = (name: string) => {
			const match = resolveToken(lightTheme, name).match(/^(\d+)ms$/);
			assert.ok(match, `Expected ms duration for ${name}`);
			return Number.parseInt(match[1], 10);
		};
		const state = parseMs('--duration-state');
		const exit = parseMs('--duration-exit');
		const enter = parseMs('--duration-enter');
		assert.ok(state <= 300, `--duration-state (${state}ms) exceeds 300ms`);
		assert.ok(exit <= 300, `--duration-exit (${exit}ms) exceeds 300ms`);
		assert.ok(enter <= 300, `--duration-enter (${enter}ms) exceeds 300ms`);
		assert.ok(exit < enter, `Expected --duration-exit (${exit}ms) < --duration-enter (${enter}ms)`);
	});
});
