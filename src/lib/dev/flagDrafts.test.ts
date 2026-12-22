import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { isDirty, withSaved } from './flagDrafts.ts';
import type { DevFlag } from '../api/dev.ts';

const saved: DevFlag = { name: 'minga_reads_via_worker', stage: 'off', note: '' };

describe('flag drafts', () => {
	it('is clean when the draft matches the saved flag', () => {
		assert.equal(isDirty(saved, { stage: 'off', note: '' }), false);
	});

	it('is dirty when the stage or the note changed', () => {
		assert.equal(isDirty(saved, { stage: 'dev', note: '' }), true);
		assert.equal(isDirty(saved, { stage: 'off', note: 'x' }), true);
	});

	it('replaces only the saved flag in the list', () => {
		const other = { name: 'other_flag' as DevFlag['name'], stage: 'all' as const, note: 'n' };
		const next = withSaved([saved, other], { ...saved, stage: 'dev' });
		assert.equal(next[0].stage, 'dev');
		assert.deepEqual(next[1], other);
	});
});
