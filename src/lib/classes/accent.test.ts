import { test } from 'node:test';
import assert from 'node:assert/strict';
import { classAccent, classIcon } from './accent.ts';

test('subject keywords pick the matching accent and icon', () => {
	assert.equal(classAccent('AP Biology'), 'bio');
	assert.equal(classAccent('World History'), 'history');
	assert.equal(classAccent('Algebra II'), 'math');
	assert.equal(classAccent('Studio Art'), 'art');
	assert.equal(classAccent('English 11'), 'english');

	assert.equal(classIcon('AP Biology'), 'bio');
	assert.equal(classIcon('World History'), 'history');
	assert.equal(classIcon('Algebra II'), 'math');
	assert.equal(classIcon('Studio Art'), 'art');
	assert.equal(classIcon('English 11'), 'english');
});

test('unknown names get a stable accent color and the school icon', () => {
	const first = classAccent('Study Hall 4');
	assert.equal(classAccent('Study Hall 4'), first);
	assert.ok(['bio', 'history', 'math', 'art', 'english'].includes(first));
	assert.equal(classIcon('Study Hall 4'), 'school');
	assert.equal(classIcon('Advisory'), 'school');
});
