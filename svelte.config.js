import adapter from '@sveltejs/adapter-static';
import { vitePreprocess } from '@sveltejs/vite-plugin-svelte';
import { execSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

function resolveVersion() {
	// Pin the resolved version in process.env so SvelteKit's cache-busted
	// `?ts=Date.now()` re-imports of this file and forked postbuild workers all
	// derive the exact same `__sveltekit_<hash>` global name.
	const cached = process.env.RAVEN_BUILD_VERSION?.trim();
	if (cached) return cached;

	const vercelSha = process.env.VERCEL_GIT_COMMIT_SHA?.trim();
	const vercelDeployId = process.env.VERCEL_DEPLOYMENT_ID?.trim();
	const vercelUrl = process.env.VERCEL_URL?.trim();

	let resolved;
	if (vercelSha) {
		resolved = vercelSha.slice(0, 12);
	} else if (vercelDeployId) {
		resolved = vercelDeployId;
	} else if (vercelUrl) {
		resolved = vercelUrl;
	} else {
		try {
			resolved = execSync('git rev-parse --short=12 HEAD', { encoding: 'utf8' }).trim();
		} catch {
			resolved = String(Date.now());
		}
	}

	let turnId = '';
	try {
		turnId = readFileSync(new URL('./BUILD_ID', import.meta.url), 'utf8').trim();
	} catch {
		turnId = '';
	}
	if (turnId && !resolved.endsWith(`-${turnId}`) && resolved !== turnId) {
		resolved = `${resolved}-${turnId}`;
	}

	// `r<RELEASE>-<sha12>-<BUILD_ID>`: the release leads, so `/_app/version.json` carries it.
	// Every web PR into main bumps RELEASE by 1; the updater and the server's 426 read it.
	let release = '';
	try {
		release = readFileSync(new URL('./RELEASE', import.meta.url), 'utf8').trim();
	} catch {
		release = '';
	}
	if (/^\d+$/.test(release)) {
		resolved = `r${release}-${resolved}`;
	}

	process.env.RAVEN_BUILD_VERSION = resolved;
	return resolved;
}

/** @type {import('@sveltejs/kit').Config} */
const config = {
	preprocess: vitePreprocess(),

	kit: {
		version: {
			name: resolveVersion()
		},
		adapter: adapter({
			pages: 'build',
			assets: 'build',
			fallback: 'index.html',
			precompress: false,
			strict: true
		})
	}
};

export default config;
