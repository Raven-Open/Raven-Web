import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { draftOf, isDirty, needsVariant, withSaved } from './flagDrafts.ts';
import type { DevFlag } from '../api/dev.ts';

const saved: DevFlag = { name: 'minga_reads_via_worker', stage: 'off', variant: '', variants: [], note: '' };
const palette: DevFlag = {
	name: 'color_palette',
	stage: 'dev',
	variant: 'blue',
	variants: ['blue', 'green'],
	note: ''
};

describe('flag drafts', () => {
	it('is clean when the draft matches the saved flag', () => {
		assert.equal(isDirty(saved, { stage: 'off', variant: '', note: '' }), false);
	});

	it('is dirty when the stage or the note changed', () => {
		assert.equal(isDirty(saved, { stage: 'dev', variant: '', note: '' }), true);
		assert.equal(isDirty(saved, { stage: 'off', variant: '', note: 'x' }), true);
	});

	it('is dirty when the variant changed', () => {
		assert.equal(isDirty(palette, draftOf(palette)), false);
		assert.equal(isDirty(palette, { ...draftOf(palette), variant: 'green' }), true);
		assert.equal(isDirty(palette, { ...draftOf(palette), variant: '' }), true);
	});

	it('starts a saved variant the flag does not offer as none', () => {
		const stale = { ...palette, variant: 'purple' };
		assert.equal(draftOf(stale).variant, '');
		assert.equal(isDirty(stale, draftOf(stale)), false);
	});

	it('needs a variant only when a versioned flag is on', () => {
		assert.equal(needsVariant(palette, { stage: 'dev', variant: '', note: '' }), true);
		assert.equal(needsVariant(palette, { stage: 'all', variant: '', note: '' }), true);
		assert.equal(needsVariant(palette, { stage: 'off', variant: '', note: '' }), false);
		assert.equal(needsVariant(palette, { stage: 'all', variant: 'green', note: '' }), false);
		assert.equal(needsVariant(saved, { stage: 'all', variant: '', note: '' }), false);
	});

	it('replaces only the saved flag in the list', () => {
		const other = { name: 'other_flag' as DevFlag['name'], stage: 'all' as const, variant: '', variants: [], note: 'n' };
		const next = withSaved([saved, other], { ...saved, stage: 'dev' });
		assert.equal(next[0].stage, 'dev');
		assert.deepEqual(next[1], other);
	});
});
