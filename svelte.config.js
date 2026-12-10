import adapter from '@sveltejs/adapter-static';
import { vitePreprocess } from '@sveltejs/vite-plugin-svelte';
import { execSync } from 'node:child_process';

function resolveVersion() {
	const vercelSha = process.env.VERCEL_GIT_COMMIT_SHA?.trim();
	if (vercelSha) return vercelSha.slice(0, 12);
	try {
		return execSync('git rev-parse --short=12 HEAD', { encoding: 'utf8' }).trim();
	} catch {
		return String(Date.now());
	}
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
