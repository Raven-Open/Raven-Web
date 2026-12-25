import { afterEach, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { ApiError } from './client.ts';
import { FLAG_NOTE_MAX, getDevFlags, setDevFlag } from './dev.ts';

const realFetch = globalThis.fetch;
let sent: { url: string; method?: string; body?: string }[] = [];

function stubFetch(status: number, body: unknown) {
	globalThis.fetch = (async (url: string, init?: RequestInit) => {
		sent.push({ url, method: init?.method, body: init?.body as string | undefined });
		return new Response(JSON.stringify(body), {
			status,
			headers: { 'content-type': 'application/json' }
		});
	}) as typeof fetch;
}

beforeEach(() => {
	sent = [];
});
afterEach(() => {
	globalThis.fetch = realFetch;
});

describe('dev flag API', () => {
	it('lists flags from GET /api/v1/dev/flags', async () => {
		const flags = [
			{ name: 'minga_reads_via_worker', stage: 'dev', variant: '', variants: [], note: 'testing' },
			{ name: 'color_palette', stage: 'all', variant: 'blue', variants: ['blue', 'green'], note: '' }
		];
		stubFetch(200, { flags });
		assert.deepEqual(await getDevFlags(), flags);
		assert.ok(sent[0].url.endsWith('/api/v1/dev/flags'));
		assert.equal(sent[0].method, 'GET');
	});

	it('treats a response without flags as an empty list', async () => {
		stubFetch(200, {});
		assert.deepEqual(await getDevFlags(), []);
	});

	it('fills in the variant fields an older server leaves out', async () => {
		const old = { name: 'minga_reads_via_worker', stage: 'dev', note: '' };
		stubFetch(200, { flags: [old] });
		assert.deepEqual(await getDevFlags(), [{ ...old, variant: '', variants: [] }]);
		stubFetch(200, old);
		assert.deepEqual(await setDevFlag('minga_reads_via_worker', { stage: 'dev', note: '' }), {
			...old,
			variant: '',
			variants: []
		});
	});

	it('PUTs the variant when given, including an empty one that clears it', async () => {
		stubFetch(200, { name: 'color_palette', stage: 'dev', variant: 'blue', variants: ['blue', 'green'], note: '' });
		const res = await setDevFlag('color_palette', { stage: 'dev', note: '', variant: 'blue' });
		assert.equal(res.variant, 'blue');
		await setDevFlag('color_palette', { stage: 'off', note: '', variant: '' });
		assert.deepEqual(
			sent.map((s) => JSON.parse(s.body ?? '')),
			[
				{ stage: 'dev', note: '', variant: 'blue' },
				{ stage: 'off', note: '', variant: '' }
			]
		);
	});

	it('PUTs the stage and note and returns the saved flag', async () => {
		const saved = { name: 'minga_reads_via_worker', stage: 'all', variant: '', variants: [], note: 'ship it' };
		stubFetch(200, saved);
		const res = await setDevFlag('minga_reads_via_worker', { stage: 'all', note: 'ship it' });
		assert.deepEqual(res, saved);
		assert.ok(sent[0].url.endsWith('/api/v1/dev/flags/minga_reads_via_worker'));
		assert.equal(sent[0].method, 'PUT');
		assert.deepEqual(JSON.parse(sent[0].body ?? ''), { stage: 'all', note: 'ship it' });
	});

	it('surfaces 403 for a non-dev account as an ApiError', async () => {
		stubFetch(403, { error: { code: 'forbidden', message: 'Dev accounts only.' } });
		await assert.rejects(getDevFlags(), (err: unknown) => err instanceof ApiError && err.status === 403);
	});

	it('surfaces 404 for an unknown flag as an ApiError', async () => {
		stubFetch(404, { error: { code: 'not_found', message: 'Unknown feature flag.' } });
		await assert.rejects(
			setDevFlag('minga_reads_via_worker', { stage: 'off', note: '' }),
			(err: unknown) => err instanceof ApiError && err.status === 404
		);
	});

	it('mirrors the server note limit', () => {
		assert.equal(FLAG_NOTE_MAX, 500);
	});
});
