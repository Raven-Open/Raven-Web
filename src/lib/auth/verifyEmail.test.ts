import assert from 'node:assert/strict';
import test from 'node:test';
import { extractOtpDigits, formatCountdown, maskEmail } from './verifyEmail.ts';

test('maskEmail keeps first character and domain', () => {
	assert.equal(maskEmail('maya.lin@lincolnhs.edu'), 'm••••@lincolnhs.edu');
	assert.equal(maskEmail('  a@b.org '), 'a••••@b.org');
	assert.equal(maskEmail('invalid'), 'invalid');
});

test('extractOtpDigits strips non-digits and caps at 6', () => {
	assert.deepEqual(extractOtpDigits('482-910'), ['4', '8', '2', '9', '1', '0']);
	assert.deepEqual(extractOtpDigits('12ab3456789'), ['1', '2', '3', '4', '5', '6']);
	assert.deepEqual(extractOtpDigits('abc'), []);
});

test('formatCountdown formats seconds as m:ss', () => {
	assert.equal(formatCountdown(30), '0:30');
	assert.equal(formatCountdown(5), '0:05');
	assert.equal(formatCountdown(0), '0:00');
	assert.equal(formatCountdown(-4), '0:00');
	assert.equal(formatCountdown(75), '1:15');
});
