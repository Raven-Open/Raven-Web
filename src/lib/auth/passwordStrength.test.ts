import assert from 'node:assert/strict';
import test from 'node:test';
import { evaluatePasswordStrength } from './passwordStrength.ts';

test('empty password has score 0 and empty label', () => {
	assert.deepEqual(evaluatePasswordStrength(''), { score: 0, label: '' });
});

test('short password (< 8 chars) is Weak (score 1)', () => {
	assert.deepEqual(evaluatePasswordStrength('abc123!'), { score: 1, label: 'Weak' });
});

test('8-char simple password is Fair (score 2)', () => {
	assert.deepEqual(evaluatePasswordStrength('abcdefgh'), { score: 2, label: 'Fair' });
});

test('8-char mixed password or 12-char simple password is Good (score 3)', () => {
	assert.deepEqual(evaluatePasswordStrength('Raven12!'), { score: 3, label: 'Good' });
	assert.deepEqual(evaluatePasswordStrength('abcdefghijkl'), { score: 3, label: 'Good' });
});

test('12+ char mixed password is Strong (score 4)', () => {
	assert.deepEqual(evaluatePasswordStrength('RavenStudy26!'), { score: 4, label: 'Strong' });
});
