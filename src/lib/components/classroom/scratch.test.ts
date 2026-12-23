import assert from 'node:assert/strict';
import test from 'node:test';
import {
	SCRATCH_MAX_BYTES,
	formatScratchBytes,
	isScratchDirty,
	normalizeScratchText,
	scratchByteLength,
	scratchDraftKey,
	validateScratchText
} from './scratch.ts';

test('normalizeScratchText converts CRLF and CR to LF', () => {
	assert.equal(normalizeScratchText('a\r\nb\rc\nd\te'), 'a\nb\nc\nd\te');
});

test('scratchByteLength measures UTF-8 bytes after normalization', () => {
	assert.equal(scratchByteLength('a\r\nb'), 3);
	assert.equal(scratchByteLength('é'), 2);
});

test('validateScratchText enforces byte limit and rejects control characters', () => {
	assert.equal(validateScratchText(''), null);
	assert.equal(validateScratchText('line 1\n\tline 2\r\nline 3'), null);
	assert.equal(validateScratchText('a'.repeat(SCRATCH_MAX_BYTES)), null);
	assert.equal(validateScratchText('a'.repeat(SCRATCH_MAX_BYTES + 1)), 'Notes are too long (16 KB max).');
	assert.equal(validateScratchText('é'.repeat(SCRATCH_MAX_BYTES / 2 + 1)), 'Notes are too long (16 KB max).');
	assert.equal(validateScratchText('a\0b'), "Notes can't contain control characters.");
	assert.equal(validateScratchText('a\x1bb'), "Notes can't contain control characters.");
});

test('isScratchDirty treats blank strings as equal and ignores CRLF differences', () => {
	assert.equal(isScratchDirty('', ''), false);
	assert.equal(isScratchDirty('   \n\t ', ''), false);
	assert.equal(isScratchDirty('a\r\nb', 'a\nb'), false);
	assert.equal(isScratchDirty('hello', ''), true);
	assert.equal(isScratchDirty('', 'hello'), true);
	assert.equal(isScratchDirty('hello ', 'hello'), true);
});

test('scratchDraftKey namespaces per course and assignment', () => {
	assert.equal(scratchDraftKey('c1', 'w1'), 'scratch-draft:c1/w1');
	assert.notEqual(scratchDraftKey('c1', 'w1'), scratchDraftKey('c1', 'w2'));
});

test('formatScratchBytes formats kilobytes with one decimal at most', () => {
	assert.equal(formatScratchBytes(14 * 1024), '14 KB / 16 KB');
	assert.equal(formatScratchBytes(15 * 1024 + 512), '15.5 KB / 16 KB');
});
