import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
	CLASS_COLOR_OPTIONS,
	classTitleTransitionName,
	defaultClassColorId,
	isClassColorId,
	resolveClassColorVar,
	resolveClassColorVarByName
} from './classColors.ts';

describe('classColors', () => {
	it('exposes the 8 curated class colors with matching CSS variables', () => {
		assert.equal(CLASS_COLOR_OPTIONS.length, 8);
		const ids = CLASS_COLOR_OPTIONS.map((o) => o.id);
		assert.deepEqual(ids, ['bio', 'history', 'math', 'art', 'english', 'teal', 'amber', 'slate']);
		for (const opt of CLASS_COLOR_OPTIONS) {
			assert.equal(opt.cssVar, `var(--color-class-${opt.id})`);
			assert.ok(opt.label.length > 0);
		}
	});

	it('maps subject keywords to curated default color IDs', () => {
		assert.equal(defaultClassColorId('AP Biology'), 'bio');
		assert.equal(defaultClassColorId('Honors Chemistry'), 'bio');
		assert.equal(defaultClassColorId('Earth Science'), 'bio');
		assert.equal(defaultClassColorId('US History'), 'history');
		assert.equal(defaultClassColorId('AP Gov'), 'history');
		assert.equal(defaultClassColorId('Economics'), 'history');
		assert.equal(defaultClassColorId('AP Calculus BC'), 'math');
		assert.equal(defaultClassColorId('Algebra 2'), 'math');
		assert.equal(defaultClassColorId('AP Stats'), 'math');
		assert.equal(defaultClassColorId('Studio Art'), 'art');
		assert.equal(defaultClassColorId('Concert Band'), 'art');
		assert.equal(defaultClassColorId('Digital Photo'), 'art');
		assert.equal(defaultClassColorId('English 11'), 'english');
		assert.equal(defaultClassColorId('AP Lit'), 'english');
		assert.equal(defaultClassColorId('Spanish 3'), 'english');
		assert.equal(defaultClassColorId('French 2'), 'english');
		assert.equal(defaultClassColorId('AP CS A'), 'teal');
		assert.equal(defaultClassColorId('Tech Lab'), 'teal');
		assert.equal(defaultClassColorId('PE 9'), 'amber');
		assert.equal(defaultClassColorId('Health'), 'amber');
		assert.equal(defaultClassColorId('Study Hall'), 'slate');
	});

	it('validates class color IDs', () => {
		assert.equal(isClassColorId('teal'), true);
		assert.equal(isClassColorId('amber'), true);
		assert.equal(isClassColorId('slate'), true);
		assert.equal(isClassColorId('neon-pink'), false);
		assert.equal(isClassColorId(null), false);
		assert.equal(isClassColorId(undefined), false);
	});

	it('prefers valid overrides and ignores invalid ones', () => {
		assert.equal(resolveClassColorVar('c1', 'AP Biology', { c1: 'teal' }), 'var(--color-class-teal)');
		assert.equal(resolveClassColorVar('c1', 'AP Biology', { c1: 'invalid' }), 'var(--color-class-bio)');
		assert.equal(resolveClassColorVar('c2', 'Study Hall', {}), 'var(--color-class-slate)');
	});

	it('sanitizes course IDs for view-transition-name', () => {
		assert.equal(classTitleTransitionName('sv:123/abc'), 'class-title-sv-123-abc');
		assert.equal(classTitleTransitionName('course_1-A'), 'class-title-course_1-A');
	});
});

describe('resolveClassColorVarByName', () => {
	it('uses the pick for a course with the same name, else the default', () => {
		const courses = [{ id: 'c1', name: 'Coding Club' }];
		assert.equal(
			resolveClassColorVarByName('Coding Club', courses, { c1: 'art' }),
			'var(--color-class-art)'
		);
		assert.equal(
			resolveClassColorVarByName('Coding Club', courses, {}),
			'var(--color-class-teal)'
		);
		assert.equal(resolveClassColorVarByName('Unknown', courses, { c1: 'art' }), 'var(--color-class-slate)');
	});
});
