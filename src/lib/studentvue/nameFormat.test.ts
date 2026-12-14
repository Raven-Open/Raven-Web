import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { formatStudentFullName } from './nameFormat.ts';

describe('formatStudentFullName', () => {
	it('returns empty string for null, undefined, and blank input', () => {
		assert.equal(formatStudentFullName(null), '');
		assert.equal(formatStudentFullName(undefined), '');
		assert.equal(formatStudentFullName(''), '');
		assert.equal(formatStudentFullName('   \t\n  '), '');
	});

	it('collapses extra whitespace', () => {
		assert.equal(formatStudentFullName('  Alex   Rivera  '), 'Alex Rivera');
		assert.equal(formatStudentFullName('  Alex\tJordan   Rivera '), 'Alex Jordan Rivera');
	});

	it('rewrites "Last, First" to "First Last"', () => {
		assert.equal(formatStudentFullName('Rivera, Alex'), 'Alex Rivera');
		assert.equal(formatStudentFullName('  Rivera ,  Alex  '), 'Alex Rivera');
	});

	it('rewrites "Last, First Middle" to "First Middle Last"', () => {
		assert.equal(formatStudentFullName('Rivera, Alex Jordan'), 'Alex Jordan Rivera');
		assert.equal(formatStudentFullName('De La Cruz, Maya Anne'), 'Maya Anne De La Cruz');
	});

	it('preserves generational suffixes after a comma', () => {
		assert.equal(formatStudentFullName('Alex Rivera, Jr.'), 'Alex Rivera, Jr.');
		assert.equal(formatStudentFullName('Alex Rivera, Jr'), 'Alex Rivera, Jr');
		assert.equal(formatStudentFullName('Alex Rivera, Sr.'), 'Alex Rivera, Sr.');
		assert.equal(formatStudentFullName('Alex Rivera, II'), 'Alex Rivera, II');
		assert.equal(formatStudentFullName('Alex Rivera, III'), 'Alex Rivera, III');
		assert.equal(formatStudentFullName('Alex Rivera, IV'), 'Alex Rivera, IV');
	});

	it('preserves "First Middle Last" and single-word names as-is', () => {
		assert.equal(formatStudentFullName('Alex Jordan Rivera'), 'Alex Jordan Rivera');
		assert.equal(formatStudentFullName('Alex'), 'Alex');
	});

	it('moves trailing generational suffix after the last name', () => {
		assert.equal(formatStudentFullName('Rivera, Alex Jr.'), 'Alex Rivera Jr.');
		assert.equal(formatStudentFullName('Rivera, Alex Jordan Jr.'), 'Alex Jordan Rivera Jr.');
		assert.equal(formatStudentFullName('Rivera, Alex III'), 'Alex Rivera III');
	});

	it('handles two-comma generational suffix', () => {
		assert.equal(formatStudentFullName('Rivera, Alex, Jr.'), 'Alex Rivera Jr.');
		assert.equal(formatStudentFullName('Rivera, Alex, IV'), 'Alex Rivera IV');
	});

	it('leaves unrecognized multiple commas or empty comma sides unchanged', () => {
		assert.equal(formatStudentFullName('Rivera, Alex, Other'), 'Rivera, Alex, Other');
		assert.equal(formatStudentFullName('Rivera, Alex, Jr., Extra'), 'Rivera, Alex, Jr., Extra');
		assert.equal(formatStudentFullName('Rivera,'), 'Rivera,');
		assert.equal(formatStudentFullName(', Alex'), ', Alex');
	});
});
