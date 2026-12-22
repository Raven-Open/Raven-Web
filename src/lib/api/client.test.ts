import { afterEach, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { ApiError, apiRequest } from './client.ts';
import { onForcedUpdateRequest, setCurrentVersion } from '../pwa/release.ts';

const realFetch = globalThis.fetch;
let sent: { url: string; headers: Record<string, string> }[] = [];

function stubFetch(status: number, body: unknown) {
	globalThis.fetch = (async (url: string, init?: RequestInit) => {
		sent.push({ url, headers: (init?.headers ?? {}) as Record<string, string> });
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

describe('apiRequest and the web release window', () => {
	it('sends this build\'s release in the Accept header on every call', async () => {
		setCurrentVersion('r7-0123456789ab-20261221-1449-u3');
		stubFetch(200, { ok: true });
		await apiRequest('/api/v1/today');
		await apiRequest('/api/v1/today/not-a-test', { method: 'POST', body: {} });
		assert.equal(sent.length, 2);
		for (const call of sent) {
			assert.equal(call.headers['Accept'], 'application/json; raven-release=7');
			assert.equal(call.headers['X-Raven-Release'], undefined);
		}
	});

	it('a build from before releases sends release 0', async () => {
		setCurrentVersion('0123456789ab-20261220-2131-p2');
		stubFetch(200, {});
		await apiRequest('/api/v1/today');
		assert.equal(sent[0].headers['Accept'], 'application/json; raven-release=0');
	});

	it('treats 426 client_too_old as a forced update and still throws the ApiError', async () => {
		setCurrentVersion('r1-abc-1');
		stubFetch(426, { error: { code: 'client_too_old', message: 'This version of Raven is out of date.' } });
		let requests = 0;
		const stop = onForcedUpdateRequest(() => (requests += 1));
		await assert.rejects(apiRequest('/api/v1/today'), (err: unknown) => {
			assert.ok(err instanceof ApiError);
			assert.equal(err.status, 426);
			assert.equal(err.code, 'client_too_old');
			return true;
		});
		stop();
		assert.equal(requests, 1);
	});

	it('other errors, and a 426 with another code, are not a forced update', async () => {
		setCurrentVersion('r1-abc-1');
		let requests = 0;
		const stop = onForcedUpdateRequest(() => (requests += 1));
		stubFetch(503, { error: { code: 'raven_updating', message: 'Raven is updating, try again in a minute.' } });
		await assert.rejects(apiRequest('/api/v1/today'));
		stubFetch(426, { error: { code: 'something_else', message: 'x' } });
		await assert.rejects(apiRequest('/api/v1/today'));
		stop();
		assert.equal(requests, 0);
	});
});
