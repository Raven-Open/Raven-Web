import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

// Layout guardrails (DESIGN.md §13 item 11): 320 px reflow, 200% text, iPad split view, on-screen keyboard.

const __dirname = dirname(fileURLToPath(import.meta.url));
const srcDir = join(__dirname, '..', '..');

function walk(dir: string, out: string[] = []): string[] {
	for (const name of readdirSync(dir)) {
		const path = join(dir, name);
		if (statSync(path).isDirectory()) walk(path, out);
		else if (/\.(svelte|css|html)$/.test(name)) out.push(path);
	}
	return out;
}

const files = walk(srcDir).map((path) => ({
	name: relative(srcDir, path),
	// Comments may mention what not to do.
	text: readFileSync(path, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')
}));

describe('layout guardrails', () => {
	it('never uses transition: all', () => {
		const offenders = files.filter((f) => /transition:\s*all\b/.test(f.text)).map((f) => f.name);
		assert.deepEqual(offenders, []);
	});

	it('never blocks pinch zoom', () => {
		const html = readFileSync(join(srcDir, 'app.html'), 'utf8');
		assert.ok(!/user-scalable\s*=\s*(no|0)/i.test(html));
		assert.ok(!/maximum-scale/i.test(html));
		assert.match(html, /viewport-fit=cover/);
		assert.match(html, /interactive-widget=resizes-content/);
	});

	it('sizes the modal by dynamic viewport height so Save stays above the keyboard', () => {
		const modal = readFileSync(join(srcDir, 'lib/components/Modal.svelte'), 'utf8');
		assert.match(modal, /max-height:\s*min\(calc\(100dvh - 2 \* var\(--space-md\)\), 900px\)/);
		assert.match(modal, /\.body\s*\{[^}]*overflow-y:\s*auto/);
	});

	it('never uses static vh for heights (the keyboard and browser chrome change it)', () => {
		const offenders = files
			.filter((f) => /(?:height|top|bottom):[^;]*[^d]\d+vh\b/.test(f.text))
			.map((f) => f.name);
		assert.deepEqual(offenders, []);
	});

	it('keeps controls at 16px on touch so iOS never zooms on focus', () => {
		const css = readFileSync(join(__dirname, 'global.css'), 'utf8');
		assert.match(
			css,
			/@media \(pointer: coarse\), \(max-width: 639px\)\s*\{\s*input,\s*select,\s*textarea\s*\{\s*font-size:\s*16px/
		);
	});

	it('uses min-height, not height, for 36 px and larger controls (200% text)', () => {
		const offenders: string[] = [];
		for (const f of files) {
			if (f.name.endsWith('GradesTable.svelte')) continue; // table rows treat height as a minimum
			for (const m of f.text.matchAll(/^\s*height:\s*(\d+)px/gm)) {
				if (Number(m[1]) >= 36) offenders.push(`${f.name}: ${m[0].trim()}`);
			}
		}
		assert.deepEqual(offenders, []);
	});

	it('keeps single-column grids shrinkable (minmax(0, 1fr)) so long words never push 320 px wide', () => {
		const offenders = files
			.filter((f) => /grid-template-columns:\s*(1fr|repeat\(\d+,\s*1fr\))\s*;/.test(f.text))
			.map((f) => f.name);
		assert.deepEqual(offenders, []);
	});

	it('pins the assignment edit Save bar on narrow and touch screens, above the keyboard', () => {
		const page = readFileSync(
			join(srcDir, 'routes/(app)/classes/[id]/assignments/[workId]/+page.svelte'),
			'utf8'
		);
		assert.match(
			page,
			/@media \(max-width: 1023px\), \(pointer: coarse\)[\s\S]*?\.foot-actions\s*\{[^}]*position:\s*sticky;[^}]*env\(safe-area-inset-bottom\)[^}]*--keyboard-inset/
		);
		assert.match(page, /window\.visualViewport/);
		assert.match(page, /removeEventListener\('resize'/);
		// Only Cancel and Save ride in the sticky bar.
		const bar = page.match(/<div class="foot-actions">([\s\S]*?)<\/div>/)?.[1] ?? '';
		assert.equal((bar.match(/<button/g) ?? []).length, 2);
	});
});
