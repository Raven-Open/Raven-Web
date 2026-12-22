import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { userHasFlag } from './userFlags.ts';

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
