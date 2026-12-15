// SvelteKit's static output boots the app from an inline <script>, which a
// `script-src 'self'` CSP (see vercel.json) would block. Move each inline script
// into a content-hashed file under /_app/ and reference it with <script src>.
// The bootstrap only uses document.currentScript.parentElement, which behaves the
// same for an external classic script.
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const BUILD_DIR = new URL('../build/', import.meta.url).pathname;

function htmlFiles(dir) {
	return readdirSync(dir).flatMap((name) => {
		const path = join(dir, name);
		if (statSync(path).isDirectory()) return name === '_app' ? [] : htmlFiles(path);
		return name.endsWith('.html') ? [path] : [];
	});
}

let moved = 0;
const bootstrapGlobals = new Set();
for (const file of htmlFiles(BUILD_DIR)) {
	const html = readFileSync(file, 'utf8');
	const out = html.replace(/<script>([\s\S]*?)<\/script>/g, (_match, body) => {
		const hash = createHash('sha256').update(body).digest('hex').slice(0, 12);
		const name = `_app/bootstrap.${hash}.js`;
		const trimmed = body.trim();
		for (const m of trimmed.matchAll(/\b(__sveltekit_[a-z0-9]+)\b/g)) {
			bootstrapGlobals.add(m[1]);
		}
		writeFileSync(join(BUILD_DIR, name), trimmed + '\n');
		moved += 1;
		return `<script src="/${name}"></script>`;
	});
	if (/<script>/.test(out)) throw new Error(`inline script left in ${file}`);
	writeFileSync(file, out);
}

// Sanity check: the __sveltekit_<hash> global initialized by bootstrap.*.js
// must match the global read by the client runtime chunks. A mismatch causes
// `Cannot read properties of undefined (reading 'data')` on boot.
function jsFiles(dir) {
	return readdirSync(dir).flatMap((name) => {
		const path = join(dir, name);
		if (statSync(path).isDirectory()) return jsFiles(path);
		return name.endsWith('.js') ? [path] : [];
	});
}
const chunkGlobals = new Set();
for (const file of jsFiles(join(BUILD_DIR, '_app/immutable'))) {
	const src = readFileSync(file, 'utf8');
	for (const m of src.matchAll(/\bglobalThis\.(__sveltekit_[a-z0-9]+)\b/g)) {
		chunkGlobals.add(m[1]);
	}
}
for (const g of chunkGlobals) {
	if (!bootstrapGlobals.has(g)) {
		throw new Error(
			`SvelteKit bootstrap global mismatch: client chunks read ${g}, ` +
				`but bootstrap initialized [${[...bootstrapGlobals].join(', ')}]`
		);
	}
}
console.log(`externalized ${moved} inline bootstrap script(s)`);
