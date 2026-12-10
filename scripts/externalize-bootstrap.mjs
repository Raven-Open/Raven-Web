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
for (const file of htmlFiles(BUILD_DIR)) {
	const html = readFileSync(file, 'utf8');
	const out = html.replace(/<script>([\s\S]*?)<\/script>/g, (_match, body) => {
		const hash = createHash('sha256').update(body).digest('hex').slice(0, 12);
		const name = `_app/bootstrap.${hash}.js`;
		writeFileSync(join(BUILD_DIR, name), body.trim() + '\n');
		moved += 1;
		return `<script src="/${name}"></script>`;
	});
	if (/<script>/.test(out)) throw new Error(`inline script left in ${file}`);
	writeFileSync(file, out);
}
console.log(`externalized ${moved} inline bootstrap script(s)`);
