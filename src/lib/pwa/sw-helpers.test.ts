import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
	buildPrecacheList,
	extractBootstrapScripts,
	isCacheableRequest,
	parsePushPayload,
	sanitizeSameOriginUrl,
	shouldCachePath,
	shouldPrecacheFile
} from './sw-helpers.ts';

const ORIGIN = 'https://raven.example';

describe('sanitizeSameOriginUrl', () => {
	it('keeps same-origin absolute and relative URLs', () => {
		assert.equal(sanitizeSameOriginUrl('/due?class=3', ORIGIN), `${ORIGIN}/due?class=3`);
		assert.equal(sanitizeSameOriginUrl(`${ORIGIN}/home#top`, ORIGIN), `${ORIGIN}/home#top`);
		assert.equal(sanitizeSameOriginUrl('flextime', ORIGIN), `${ORIGIN}/flextime`);
	});

	it('falls back to the root for cross-origin and protocol-relative URLs', () => {
		assert.equal(sanitizeSameOriginUrl('https://evil.example/x', ORIGIN), `${ORIGIN}/`);
		assert.equal(sanitizeSameOriginUrl('//evil.example/x', ORIGIN), `${ORIGIN}/`);
		assert.equal(sanitizeSameOriginUrl('javascript:alert(1)', ORIGIN), `${ORIGIN}/`);
		assert.equal(sanitizeSameOriginUrl('data:text/html,hi', ORIGIN), `${ORIGIN}/`);
	});

	it('rejects backslashes and control characters', () => {
		assert.equal(sanitizeSameOriginUrl('/\\evil.example', ORIGIN), `${ORIGIN}/`);
		assert.equal(sanitizeSameOriginUrl('\\\\evil.example', ORIGIN), `${ORIGIN}/`);
		assert.equal(sanitizeSameOriginUrl('/home\n', ORIGIN), `${ORIGIN}/`);
		assert.equal(sanitizeSameOriginUrl('/ho\tme', ORIGIN), `${ORIGIN}/`);
		assert.equal(sanitizeSameOriginUrl('/home\u007f', ORIGIN), `${ORIGIN}/`);
		assert.equal(sanitizeSameOriginUrl('\u0000/home', ORIGIN), `${ORIGIN}/`);
	});

	it('falls back for non-strings and unparseable input', () => {
		assert.equal(sanitizeSameOriginUrl(undefined, ORIGIN), `${ORIGIN}/`);
		assert.equal(sanitizeSameOriginUrl(42, ORIGIN), `${ORIGIN}/`);
		assert.equal(sanitizeSameOriginUrl({ href: '/home' }, ORIGIN), `${ORIGIN}/`);
		assert.equal(sanitizeSameOriginUrl('http://[bad', ORIGIN), `${ORIGIN}/`);
	});
});

describe('isCacheableRequest', () => {
	const req = (method: string, href: string) => isCacheableRequest(method, new URL(href), ORIGIN);

	it('accepts same-origin GETs for app files', () => {
		assert.equal(req('GET', `${ORIGIN}/`), true);
		assert.equal(req('GET', `${ORIGIN}/_app/immutable/entry/start.abc.js`), true);
		assert.equal(req('get', `${ORIGIN}/manifest.webmanifest`), true);
	});

	it('rejects anything that is not a GET', () => {
		for (const method of ['POST', 'PUT', 'PATCH', 'DELETE', 'HEAD']) {
			assert.equal(req(method, `${ORIGIN}/`), false);
		}
	});

	it('rejects cross-origin requests, including the API host', () => {
		assert.equal(req('GET', 'https://raven-api.example/grades'), false);
		assert.equal(req('GET', 'https://www.google.com/recaptcha/api.js'), false);
		assert.equal(req('GET', 'http://raven.example/'), false);
	});

	it('rejects /api, /api/*, version.json and the worker scripts', () => {
		assert.equal(req('GET', `${ORIGIN}/api`), false);
		assert.equal(req('GET', `${ORIGIN}/api/classes`), false);
		assert.equal(req('GET', `${ORIGIN}/API/classes`), false);
		assert.equal(req('GET', `${ORIGIN}/%61pi/classes`), false);
		assert.equal(req('GET', `${ORIGIN}//api/classes`), false);
		assert.equal(req('GET', `${ORIGIN}/_app/version.json`), false);
		assert.equal(req('GET', `${ORIGIN}/service-worker.js`), false);
		assert.equal(req('GET', `${ORIGIN}/sw.js`), false);
	});

	it('does not confuse /apiary or /apis with /api', () => {
		assert.equal(req('GET', `${ORIGIN}/apiary.png`), true);
	});
});

describe('shouldCachePath', () => {
	it('caches hashed build output and the bootstrap script on a miss', () => {
		assert.equal(shouldCachePath('/_app/immutable/chunks/abc.js'), true);
		assert.equal(shouldCachePath('/_app/immutable/assets/commissioner-latin-400-normal.1a2b.woff2'), true);
		assert.equal(shouldCachePath('/_app/bootstrap.44cbd3b75a63.js'), true);
	});

	it('does not cache other paths, the API, or version.json', () => {
		assert.equal(shouldCachePath('/'), false);
		assert.equal(shouldCachePath('/home'), false);
		assert.equal(shouldCachePath('/api/grades'), false);
		assert.equal(shouldCachePath('/_app/version.json'), false);
		assert.equal(shouldCachePath('/_app/bootstrap.js'), false);
		assert.equal(shouldCachePath('/_app/bootstrap.abc.json'), false);
		assert.equal(shouldCachePath('/_app/immutable'), false);
	});
});

describe('shouldPrecacheFile', () => {
	it('keeps runtime static files', () => {
		for (const path of ['/manifest.webmanifest', '/icon.svg', '/icon-192.png', '/theme-init.js', '/font-fallbacks.css']) {
			assert.equal(shouldPrecacheFile(path), true, path);
		}
	});

	it('drops junk, source maps, setup screenshots and non-cacheable paths', () => {
		for (const path of [
			'/.DS_Store',
			'/help/.DS_Store',
			'/app.js.map',
			'/help/1-signin-email.png',
			'/classroom/deploy-dialog.png',
			'/_app/version.json',
			'/service-worker.js',
			'/sw.js',
			'/api/anything'
		]) {
			assert.equal(shouldPrecacheFile(path), false, path);
		}
	});
});

describe('buildPrecacheList', () => {
	it('starts with the shell root and de-duplicates build and static files', () => {
		const list = buildPrecacheList(
			['/_app/immutable/entry/start.a.js', '/_app/immutable/entry/start.a.js', '/_app/version.json'],
			['/icon.svg', '/.DS_Store', '/help/x.png', '/icon.svg', '/_app/immutable/entry/start.a.js']
		);
		assert.deepEqual(list, ['/', '/_app/immutable/entry/start.a.js', '/icon.svg']);
	});

	it('skips source maps and legacy .woff fonts but keeps woff2', () => {
		const list = buildPrecacheList(
			[
				'/_app/immutable/assets/commissioner-latin-400-normal.a.woff2',
				'/_app/immutable/assets/commissioner-latin-400-normal.b.woff',
				'/_app/immutable/entry/app.js.map'
			],
			[]
		);
		assert.deepEqual(list, ['/', '/_app/immutable/assets/commissioner-latin-400-normal.a.woff2']);
	});

	it('is just the root when there is nothing to cache', () => {
		assert.deepEqual(buildPrecacheList([], []), ['/']);
	});
});

describe('extractBootstrapScripts', () => {
	it('finds the externalized bootstrap script', () => {
		const html =
			'<head><script src="/theme-init.js"></script></head><body><script src="/_app/bootstrap.44cbd3b75a63.js"></script></body>';
		assert.deepEqual(extractBootstrapScripts(html), ['/_app/bootstrap.44cbd3b75a63.js']);
	});

	it('handles attribute order, quote style and duplicates', () => {
		const html = `<script type="text/javascript" src='/_app/bootstrap.aa11.js' defer></script>
			<script src="/_app/bootstrap.aa11.js"></script><script src="/_app/bootstrap.bb22.js"></script>`;
		assert.deepEqual(extractBootstrapScripts(html), ['/_app/bootstrap.aa11.js', '/_app/bootstrap.bb22.js']);
	});

	it('ignores other scripts, cross-origin bootstrap lookalikes and inline code', () => {
		const html = `<script src="/theme-init.js"></script>
			<script src="https://evil.example/_app/bootstrap.abc.js"></script>
			<script src="/other/_app/bootstrap.abc.js"></script>
			<script>__sveltekit_x = {};</script>
			<link rel="modulepreload" href="/_app/immutable/entry/start.a.js">`;
		assert.deepEqual(extractBootstrapScripts(html), []);
	});

	it('returns nothing for empty html', () => {
		assert.deepEqual(extractBootstrapScripts(''), []);
	});
});

describe('parsePushPayload', () => {
	it('returns safe defaults for null, undefined, and non-objects', () => {
		const expected = {
			title: 'Raven',
			body: 'Open Raven to keep syncing',
			url: `${ORIGIN}/`
		};
		assert.deepEqual(parsePushPayload(null, ORIGIN), expected);
		assert.deepEqual(parsePushPayload(undefined, ORIGIN), expected);
		assert.deepEqual(parsePushPayload('hello', ORIGIN), expected);
		assert.deepEqual(parsePushPayload(123, ORIGIN), expected);
	});

	it('trims title/body, sanitizes url, and preserves valid tag + renotify', () => {
		assert.deepEqual(
			parsePushPayload(
				{
					title: '  Grade digest  ',
					body: '  New grades posted in 2 classes  ',
					url: '/classes?tab=grades',
					tag: 'raven-grade-digest',
					renotify: true
				},
				ORIGIN
			),
			{
				title: 'Grade digest',
				body: 'New grades posted in 2 classes',
				url: `${ORIGIN}/classes?tab=grades`,
				tag: 'raven-grade-digest',
				renotify: true
			}
		);
	});

	it('rejects cross-origin urls and keeps valid tag without renotify when omitted', () => {
		assert.deepEqual(
			parsePushPayload(
				{
					title: 'Today',
					body: '2 items due today',
					url: 'https://evil.example/phish',
					tag: 'raven-today'
				},
				ORIGIN
			),
			{
				title: 'Today',
				body: '2 items due today',
				url: `${ORIGIN}/`,
				tag: 'raven-today'
			}
		);
	});

	it('drops invalid tags and ignores renotify when tag is absent or invalid', () => {
		const badTags = [
			'',
			'has space',
			'raven/today',
			'raven\ntoday',
			'raven\u0000today',
			'raven\u007ftoday',
			'a'.repeat(65)
		];
		for (const bad of badTags) {
			const parsed = parsePushPayload({ tag: bad, renotify: true }, ORIGIN);
			assert.equal('tag' in parsed, false, `expected tag ${JSON.stringify(bad)} to be dropped`);
			assert.equal('renotify' in parsed, false, `expected renotify to be dropped for tag ${JSON.stringify(bad)}`);
		}
		const noTag = parsePushPayload({ renotify: true }, ORIGIN);
		assert.equal('renotify' in noTag, false);
	});

	it('accepts max-length 64 char ASCII slug tag and ignores non-boolean renotify', () => {
		const tag64 = 'raven-grade:' + 'a'.repeat(52);
		assert.equal(tag64.length, 64);
		assert.deepEqual(parsePushPayload({ tag: tag64, renotify: 'yes' }, ORIGIN), {
			title: 'Raven',
			body: 'Open Raven to keep syncing',
			url: `${ORIGIN}/`,
			tag: tag64
		});
	});
});
