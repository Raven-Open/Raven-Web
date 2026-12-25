import { afterEach, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { ApiError } from './client.ts';
import {
	FLAG_NOTE_MAX,
	GROUP_NAME_MAX,
	createDevFlagGroup,
	deleteDevFlagGroup,
	getDevFlagGroups,
	getDevFlags,
	getDevUsers,
	setDevFlag,
	updateDevFlagGroup
} from './dev.ts';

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
			{ name: 'minga_reads_via_worker', stage: 'dev', group_id: null, variant: '', variants: [], note: 'testing' },
			{
				name: 'color_palette',
				stage: 'off',
				group_id: 'g1',
				variant: 'blue',
				variants: ['blue', 'green'],
				note: ''
			}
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

	it('fills in the group and variant fields an older server leaves out', async () => {
		const old = { name: 'minga_reads_via_worker', stage: 'dev', note: '' };
		stubFetch(200, { flags: [old] });
		assert.deepEqual(await getDevFlags(), [{ ...old, group_id: null, variant: '', variants: [] }]);
		stubFetch(200, old);
		assert.deepEqual(await setDevFlag('minga_reads_via_worker', { stage: 'dev', group_id: null, note: '' }), {
			...old,
			group_id: null,
			variant: '',
			variants: []
		});
	});

	it('PUTs the variant when given, including an empty one that clears it', async () => {
		stubFetch(200, { name: 'color_palette', stage: 'dev', variant: 'blue', variants: ['blue', 'green'], note: '' });
		const res = await setDevFlag('color_palette', { stage: 'dev', group_id: null, note: '', variant: 'blue' });
		assert.equal(res.variant, 'blue');
		await setDevFlag('color_palette', { stage: 'off', group_id: null, note: '', variant: '' });
		assert.deepEqual(
			sent.map((s) => JSON.parse(s.body ?? '')),
			[
				{ stage: 'dev', group_id: null, note: '', variant: 'blue' },
				{ stage: 'off', group_id: null, note: '', variant: '' }
			]
		);
	});

	it('PUTs the stage, group and note and returns the saved flag with the active flags', async () => {
		const saved = {
			name: 'minga_reads_via_worker',
			stage: 'off',
			group_id: 'g1',
			variant: '',
			variants: [],
			note: 'ship it',
			active_flags: ['color_palette'],
			active_flag_variants: { color_palette: 'green' }
		};
		stubFetch(200, saved);
		const res = await setDevFlag('minga_reads_via_worker', { stage: 'off', group_id: 'g1', note: 'ship it' });
		assert.deepEqual(res, saved);
		assert.ok(sent[0].url.endsWith('/api/v1/dev/flags/minga_reads_via_worker'));
		assert.equal(sent[0].method, 'PUT');
		assert.deepEqual(JSON.parse(sent[0].body ?? ''), { stage: 'off', group_id: 'g1', note: 'ship it' });
	});

	it('surfaces 403 for a non-dev account as an ApiError', async () => {
		stubFetch(403, { error: { code: 'forbidden', message: 'Dev accounts only.' } });
		await assert.rejects(getDevFlags(), (err: unknown) => err instanceof ApiError && err.status === 403);
	});

	it('surfaces 404 for an unknown flag as an ApiError', async () => {
		stubFetch(404, { error: { code: 'not_found', message: 'Unknown feature flag.' } });
		await assert.rejects(
			setDevFlag('minga_reads_via_worker', { stage: 'off', group_id: null, note: '' }),
			(err: unknown) => err instanceof ApiError && err.status === 404
		);
	});

	it('mirrors the server limits', () => {
		assert.equal(FLAG_NOTE_MAX, 500);
		assert.equal(GROUP_NAME_MAX, 80);
	});
});

describe('dev flag groups API', () => {
	const group = { id: 'g1', name: 'Group 1', member_ids: ['u1'] };
	const active = { active_flags: ['color_palette'], active_flag_variants: { color_palette: 'green' } };

	it('lists groups and users', async () => {
		stubFetch(200, { groups: [group] });
		assert.deepEqual(await getDevFlagGroups(), [group]);
		const user = { id: 'u1', email: 'a@example.test', is_dev: true };
		stubFetch(200, { users: [user] });
		assert.deepEqual(await getDevUsers(), [user]);
		assert.ok(sent[0].url.endsWith('/api/v1/dev/flag-groups'));
		assert.ok(sent[1].url.endsWith('/api/v1/dev/users'));
	});

	it('creates a group by name', async () => {
		stubFetch(201, { ...group, member_ids: [] });
		assert.deepEqual(await createDevFlagGroup('Group 1'), { ...group, member_ids: [] });
		assert.equal(sent[0].method, 'POST');
		assert.deepEqual(JSON.parse(sent[0].body ?? ''), { name: 'Group 1' });
	});

	it('sends only the changed fields of a group', async () => {
		stubFetch(200, { group, ...active });
		assert.deepEqual(await updateDevFlagGroup('g1', { member_ids: ['u1'] }), { group, ...active });
		await updateDevFlagGroup('g1', { name: 'Renamed' });
		assert.ok(sent.every((s) => s.method === 'PUT' && s.url.endsWith('/api/v1/dev/flag-groups/g1')));
		assert.deepEqual(
			sent.map((s) => JSON.parse(s.body ?? '')),
			[{ member_ids: ['u1'] }, { name: 'Renamed' }]
		);
	});

	it('deletes a group and returns the flags left on', async () => {
		stubFetch(200, active);
		assert.deepEqual(await deleteDevFlagGroup('g1'), active);
		assert.equal(sent[0].method, 'DELETE');
		assert.ok(sent[0].url.endsWith('/api/v1/dev/flag-groups/g1'));
	});

	it('surfaces a taken group name as an ApiError', async () => {
		stubFetch(409, { error: { code: 'group_name_taken', message: 'A group with that name already exists.' } });
		await assert.rejects(
			createDevFlagGroup('Group 1'),
			(err: unknown) => err instanceof ApiError && err.status === 409
		);
	});
});
