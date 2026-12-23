import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import {
	EMPTY_TYPE_AHEAD,
	findTypeAheadMatch,
	isBufferActive,
	isTypeAheadKey,
	nextTypeAheadBuffer,
	TYPE_AHEAD_RESET_MS
} from './typeAhead.ts';

const OPTIONS = [
	{ label: 'Algebra I' },
	{ label: 'Algebra II' },
	{ label: 'AP Biology' },
	{ label: 'Art History', disabled: true },
	{ label: 'Chemistry' },
	{ label: 'Spanish III' }
];

describe('Select type-ahead', () => {
	test('accepts printable keys and ignores modifiers or leading space', () => {
		assert.equal(isTypeAheadKey({ key: 'a' }, false), true);
		assert.equal(isTypeAheadKey({ key: ' ' }, false), false);
		assert.equal(isTypeAheadKey({ key: ' ' }, true), true);
		assert.equal(isTypeAheadKey({ key: 'a', ctrlKey: true }, false), false);
		assert.equal(isTypeAheadKey({ key: 'a', metaKey: true }, false), false);
		assert.equal(isTypeAheadKey({ key: 'a', altKey: true }, false), false);
		assert.equal(isTypeAheadKey({ key: 'ArrowDown' }, false), false);
		assert.equal(isTypeAheadKey({ key: 'Enter' }, true), false);
	});

	test('buffers within 500 ms and resets after timeout', () => {
		const s1 = nextTypeAheadBuffer(EMPTY_TYPE_AHEAD, 'A', 1000);
		assert.deepEqual(s1, { buffer: 'a', lastKeyAt: 1000 });
		assert.equal(isBufferActive(s1, 1000 + TYPE_AHEAD_RESET_MS), true);
		assert.equal(isBufferActive(s1, 1000 + TYPE_AHEAD_RESET_MS + 1), false);

		const s2 = nextTypeAheadBuffer(s1, 'p', 1200);
		assert.deepEqual(s2, { buffer: 'ap', lastKeyAt: 1200 });

		const s3 = nextTypeAheadBuffer(s2, 'c', 1200 + TYPE_AHEAD_RESET_MS + 1);
		assert.deepEqual(s3, { buffer: 'c', lastKeyAt: 1200 + TYPE_AHEAD_RESET_MS + 1 });
	});

	test('cycles single/repeated characters, skips disabled options, and wraps', () => {
		assert.equal(findTypeAheadMatch(OPTIONS, 'a', -1), 0); // Algebra I
		assert.equal(findTypeAheadMatch(OPTIONS, 'a', 0), 1); // Algebra II
		assert.equal(findTypeAheadMatch(OPTIONS, 'aa', 1), 2); // AP Biology (skips disabled Art History)
		assert.equal(findTypeAheadMatch(OPTIONS, 'a', 2), 0); // wraps back to Algebra I
	});

	test('matches multi-character prefixes including spaces and stays on current match', () => {
		assert.equal(findTypeAheadMatch(OPTIONS, 'ap', 0), 2);
		assert.equal(findTypeAheadMatch(OPTIONS, 'ap b', 2), 2);
		assert.equal(findTypeAheadMatch(OPTIONS, 'algebra ii', 0), 1);
		assert.equal(findTypeAheadMatch(OPTIONS, 'art', 0), -1); // disabled
		assert.equal(findTypeAheadMatch(OPTIONS, 'zzz', 0), -1);
		assert.equal(findTypeAheadMatch([], 'a', 0), -1);
	});
});
