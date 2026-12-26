import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
	audienceOf,
	blockedReason,
	byName,
	dependenciesOf,
	draftOf,
	isDirty,
	needsVariant,
	requirementText,
	sameMembers,
	withAudience,
	withSaved,
	withoutGroup
} from './flagDrafts.ts';
import type { DevFlag, DevFlagGroup } from '../api/dev.ts';

const saved: DevFlag = { name: 'minga_reads_via_worker', stage: 'off', group_id: null, variant: '', variants: [], note: '' };
const palette: DevFlag = {
	name: 'color_palette',
	stage: 'dev',
	group_id: null,
	variant: 'blue',
	variants: ['blue', 'green'],
	note: ''
};

describe('flag drafts', () => {
	it('is clean when the draft matches the saved flag', () => {
		assert.equal(isDirty(saved, { stage: 'off', group_id: null, variant: '', note: '' }), false);
	});

	it('is dirty when the stage or the note changed', () => {
		assert.equal(isDirty(saved, { stage: 'dev', group_id: null, variant: '', note: '' }), true);
		assert.equal(isDirty(saved, { stage: 'off', group_id: null, variant: '', note: 'x' }), true);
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
		assert.equal(needsVariant(palette, { stage: 'dev', group_id: null, variant: '', note: '' }), true);
		assert.equal(needsVariant(palette, { stage: 'all', group_id: null, variant: '', note: '' }), true);
		assert.equal(needsVariant(palette, { stage: 'off', group_id: null, variant: '', note: '' }), false);
		assert.equal(needsVariant(palette, { stage: 'all', group_id: null, variant: 'green', note: '' }), false);
		assert.equal(needsVariant(saved, { stage: 'all', group_id: null, variant: '', note: '' }), false);
	});

	it('replaces only the saved flag in the list', () => {
		const other = { name: 'other_flag' as DevFlag['name'], stage: 'all' as const, group_id: null, variant: '', variants: [], note: 'n' };
		const next = withSaved([saved, other], { ...saved, stage: 'dev' });
		assert.equal(next[0].stage, 'dev');
		assert.deepEqual(next[1], other);
	});

	it('is dirty when the target group changed', () => {
		assert.equal(isDirty(saved, { ...draftOf(saved), group_id: 'g1' }), true);
		const grouped = { ...saved, group_id: 'g1' };
		assert.equal(isDirty(grouped, draftOf(grouped)), false);
		assert.equal(isDirty(grouped, { ...draftOf(grouped), group_id: 'g2' }), true);
		assert.equal(isDirty(grouped, { ...draftOf(grouped), group_id: null }), true);
	});

	it('needs a variant when a versioned flag targets a group', () => {
		const draft = { ...draftOf(palette), stage: 'off' as const, group_id: 'g1' };
		assert.equal(needsVariant(palette, draft), false);
		assert.equal(needsVariant(palette, { ...draft, variant: '' }), true);
	});

	it('round-trips every audience through the select value', () => {
		const draft = draftOf(palette);
		for (const audience of ['stage:off', 'stage:dev', 'stage:all', 'group:g1']) {
			assert.equal(audienceOf(withAudience(draft, audience)), audience);
		}
		assert.deepEqual(withAudience(draft, 'group:g1'), { ...draft, stage: 'off', group_id: 'g1' });
		assert.deepEqual(withAudience({ ...draft, group_id: 'g1' }, 'stage:all'), { ...draft, stage: 'all' });
	});

	it('turns off only what targeted a deleted group', () => {
		const grouped = { ...saved, group_id: 'g1' };
		assert.deepEqual(withoutGroup(grouped, 'g1'), saved);
		assert.equal(withoutGroup(grouped, 'g2'), grouped);
		assert.equal(withoutGroup(palette, 'g1'), palette);
	});
});

describe('user groups', () => {
	it('compares members in any order', () => {
		assert.equal(sameMembers([], []), true);
		assert.equal(sameMembers(['a', 'b'], ['b', 'a']), true);
		assert.equal(sameMembers(['a', 'b'], ['a']), false);
		assert.equal(sameMembers(['a', 'b'], ['a', 'c']), false);
	});

	it('sorts by name without touching the list it was given', () => {
		const groups: DevFlagGroup[] = ['Group 2', 'Group 1'].map((name) => ({ id: name, name, member_ids: [] }));
		assert.deepEqual(byName(groups).map((g) => g.name), ['Group 1', 'Group 2']);
		assert.equal(groups[0].name, 'Group 2');
	});
});

describe('flag dependencies', () => {
	const progress: DevFlag = {
		...saved,
		name: 'classes_grade_progress',
		stage: 'dev',
		variant: 'bars',
		variants: ['rings', 'bars']
	};
	const user = { id: 'u1', is_dev: true };
	const groups: DevFlagGroup[] = [{ id: 'g1', name: 'Group 1', member_ids: ['u1'] }];

	it('says what a flag requires', () => {
		assert.equal(requirementText(dependenciesOf('classes_grade_progress')), 'Requires classes_redesign off');
		assert.equal(requirementText(dependenciesOf('classes_redesign')), null);
		assert.equal(
			requirementText([
				{ kind: 'on', flag: 'grades_redesign' },
				{ kind: 'variant', flag: 'color_palette', variant: 'green' }
			]),
			'Requires grades_redesign on, color_palette set to green'
		);
	});

	it('treats a flag this build does not know as having no dependencies', () => {
		assert.deepEqual(dependenciesOf('flag_from_the_future' as DevFlag['name']), []);
	});

	it('explains a flag that a dependency holds back for this user', () => {
		const blocking = { ...user, flags: ['classes_redesign' as const] };
		assert.equal(blockedReason(progress, blocking, groups), 'classes_redesign is on');
		assert.equal(blockedReason({ ...progress, stage: 'off', group_id: 'g1' }, blocking, groups), 'classes_redesign is on');
		assert.equal(blockedReason(progress, { ...user, flags: [] }, groups), null);
	});

	it('stays quiet when the audience does not cover this user anyway', () => {
		const blocking = { ...user, flags: ['classes_redesign' as const] };
		assert.equal(blockedReason({ ...progress, stage: 'off' }, blocking, groups), null);
		assert.equal(blockedReason({ ...progress, stage: 'off', group_id: 'g2' }, blocking, groups), null);
		assert.equal(blockedReason(progress, { ...blocking, is_dev: false }, groups), null);
		assert.equal(blockedReason(progress, null, groups), null);
	});

	it('explains unmet on and variant dependencies', () => {
		const variant = [{ kind: 'variant', flag: 'color_palette', variant: 'green' }] as const;
		assert.equal(blockedReason(progress, user, groups, [{ kind: 'on', flag: 'grades_redesign' }]), 'grades_redesign is off');
		assert.equal(blockedReason(progress, user, groups, variant), "color_palette isn't set to green");
		const green = { ...user, flags: ['color_palette' as const], flag_variants: { color_palette: 'green' } };
		assert.equal(blockedReason(progress, green, groups, variant), null);
	});
});
