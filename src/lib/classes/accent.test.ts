import { test } from 'node:test';
import assert from 'node:assert/strict';
import { classAccent } from './accent.ts';

test('subject keywords pick the matching accent', () => {
	assert.equal(classAccent('AP Biology'), 'bio');
	assert.equal(classAccent('World History'), 'history');
	assert.equal(classAccent('Algebra II'), 'math');
	assert.equal(classAccent('Studio Art'), 'art');
	assert.equal(classAccent('English 11'), 'english');
});

test('unknown names get a stable accent', () => {
	const first = classAccent('Study Hall 4');
	assert.equal(classAccent('Study Hall 4'), first);
	assert.ok(['bio', 'history', 'math', 'art', 'english'].includes(first));
});
