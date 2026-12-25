import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { userFlagVariant, userHasFlag } from './userFlags.ts';

describe('userHasFlag', () => {
	it('is true when /auth/me lists the flag', () => {
		assert.equal(userHasFlag({ flags: ['minga_reads_via_worker'] }, 'minga_reads_via_worker'), true);
	});

	it('is false when the flag is not listed', () => {
		assert.equal(userHasFlag({ flags: [] }, 'minga_reads_via_worker'), false);
	});

	it('is false for an older server that sends no flags', () => {
		assert.equal(userHasFlag({}, 'minga_reads_via_worker'), false);
		assert.equal(userHasFlag({ flags: null }, 'minga_reads_via_worker'), false);
	});

	it('is false when nobody is signed in', () => {
		assert.equal(userHasFlag(null, 'minga_reads_via_worker'), false);
		assert.equal(userHasFlag(undefined, 'minga_reads_via_worker'), false);
	});
});

describe('userFlagVariant', () => {
	it('returns a known variant', () => {
		assert.equal(userFlagVariant({ flag_variants: { color_palette: 'blue' } }, 'color_palette'), 'blue');
		assert.equal(userFlagVariant({ flag_variants: { color_palette: 'green' } }, 'color_palette'), 'green');
	});

	it('is null for an unknown or empty variant', () => {
		assert.equal(userFlagVariant({ flag_variants: { color_palette: 'purple' } }, 'color_palette'), null);
		assert.equal(userFlagVariant({ flag_variants: { color_palette: '' } }, 'color_palette'), null);
	});

	it('is null for a flag without variants', () => {
		assert.equal(userFlagVariant({ flag_variants: { classes_redesign: 'blue' } }, 'classes_redesign'), null);
	});

	it('is null when the flag is off, the server is older, or nobody is signed in', () => {
		assert.equal(userFlagVariant({ flag_variants: {} }, 'color_palette'), null);
		assert.equal(userFlagVariant({ flag_variants: null }, 'color_palette'), null);
		assert.equal(userFlagVariant({}, 'color_palette'), null);
		assert.equal(userFlagVariant(null, 'color_palette'), null);
		assert.equal(userFlagVariant(undefined, 'color_palette'), null);
	});
});
