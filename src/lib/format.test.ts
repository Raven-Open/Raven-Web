import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { formatDateTime, formatDelta, formatDueCompact, formatPercent, formatSynced, keepTimeTogether } from './format.ts';

describe('formatDueCompact', () => {
	// 2026-12-13 18:00 PST (UTC-8)
	const now = new Date('2026-12-14T02:00:00Z');

	it('renders empty string for null, undefined, or invalid dates', () => {
		assert.equal(formatDueCompact(null, { now }), '');
		assert.equal(formatDueCompact(undefined, { now }), '');
		assert.equal(formatDueCompact('', { now }), '');
		assert.equal(formatDueCompact('not-a-date', { now }), '');
	});

	it('formats date-only YYYY-MM-DD strings without timezone shift or time', () => {
		assert.equal(formatDueCompact('2026-12-11', { now }), 'Dec 11');
		assert.equal(formatDueCompact('2026-12-11', { now, includeDuePrefix: true }), 'Due Dec 11');
		assert.equal(formatDueCompact('2026-12-15', { now, includeDuePrefix: true }), 'Due Dec 15');
	});

	it('hides time for past calendar days in America/Los_Angeles', () => {
		// 2026-12-11 23:59 PST = 2026-12-12T07:59:00Z
		assert.equal(
			formatDueCompact('2026-12-12T07:59:00Z', { now, includeDuePrefix: true }),
			'Due Dec 11'
		);
		// 2026-12-11 15:00 PST = 2026-12-11T23:00:00Z
		assert.equal(formatDueCompact('2026-12-11T23:00:00Z', { now }), 'Dec 11');
	});

	it('keeps time for earlier today (same calendar day in Pacific)', () => {
		// 2026-12-13 08:30 PST = 2026-12-13T16:30:00Z (earlier than now 18:00 PST)
		assert.equal(
			formatDueCompact('2026-12-13T16:30:00Z', { now, includeDuePrefix: true }),
			'Due Today, 8:30 AM'
		);
		assert.equal(formatDueCompact('2026-12-13T16:30:00Z', { now }), 'Today, 8:30 AM');
		assert.equal(formatDueCompact('2026-12-13T16:30:00Z', { now, shortToday: true }), '8:30 AM');
	});

	it('renders 11:59 PM Pacific as a real time (no EOD) for today and future dates', () => {
		// 2026-12-13 23:59 PST = 2026-12-14T07:59:00Z
		assert.equal(
			formatDueCompact('2026-12-14T07:59:00Z', { now, includeDuePrefix: true }),
			'Due Today, 11:59 PM'
		);
		assert.equal(formatDueCompact('2026-12-14T07:59:00Z', { now, shortToday: true }), '11:59 PM');
		// 2026-12-15 23:59 PST = 2026-12-16T07:59:00Z
		assert.equal(
			formatDueCompact('2026-12-16T07:59:00Z', { now, includeDuePrefix: true }),
			'Due Dec 15, 11:59 PM'
		);
	});

	it('keeps non-11:59 times for future dates', () => {
		// 2026-12-15 15:00 PST = 2026-12-15T23:00:00Z
		assert.equal(
			formatDueCompact('2026-12-15T23:00:00Z', { now, includeDuePrefix: true }),
			'Due Dec 15, 3:00 PM'
		);
		assert.equal(formatDueCompact('2026-12-15T23:00:00Z', { now }), 'Dec 15, 3:00 PM');
	});

	it('supports dateOnly override even for future timestamps', () => {
		assert.equal(
			formatDueCompact('2026-12-15T23:00:00Z', { now, includeDuePrefix: true, dateOnly: true }),
			'Due Dec 15'
		);
	});
});

describe('formatPercent and formatDelta precision', () => {
	it('formats up to 3 decimals without trailing zeros', () => {
		assert.equal(formatPercent(91.90476, 3), '91.905%');
		assert.equal(formatPercent(90.5, 3), '90.5%');
		assert.equal(formatPercent(90, 3), '90%');
		assert.equal(formatDelta(1.23456, 3), '+1.235');
		assert.equal(formatDelta(-0.0042, 3), '−0.004');
		assert.equal(formatDelta(0.0001, 3), '0');
	});
});

describe('keepTimeTogether', () => {
	it('joins a time to its AM/PM with a no-break space', () => {
		assert.equal(keepTimeTogether('Register before Thu, Dec 17, 9:15 AM'), 'Register before Thu, Dec 17, 9:15\u00A0AM');
		assert.equal(keepTimeTogether('3 pm'), '3\u00A0pm');
	});

	it('leaves text without a clock time alone', () => {
		assert.equal(keepTimeTogether('Posted Dec 9, 2026 at 10:05 PM'), 'Posted Dec 9, 2026 at 10:05\u00A0PM');
		assert.equal(keepTimeTogether('No PM here, 2 PMs'), 'No PM here, 2 PMs');
		assert.equal(keepTimeTogether('14:30'), '14:30');
	});
});

describe('formatDateTime / formatSynced', () => {
	it('never leave AM or PM behind a breaking space', () => {
		assert.ok(!/ (AM|PM)\b/.test(formatDateTime('2026-12-13T16:30:00Z')));
		const stamp = '2026-12-13T16:30:00Z';
		assert.ok(!/ (AM|PM)\b/.test(formatSynced(stamp, new Date(stamp))));
	});
});
