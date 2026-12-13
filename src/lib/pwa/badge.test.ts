import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
	MAX_BADGE_COUNT,
	applyAppBadge,
	countDueAndMissing,
	formatBadgedTitle,
	normalizeBadgeCount,
	type BadgeNavigator
} from './badge.ts';

describe('normalizeBadgeCount', () => {
	it('returns 0 for zero, negative, NaN, and Infinity', () => {
		assert.equal(normalizeBadgeCount(0), 0);
		assert.equal(normalizeBadgeCount(-3), 0);
		assert.equal(normalizeBadgeCount(Number.NaN), 0);
		assert.equal(normalizeBadgeCount(Number.POSITIVE_INFINITY), 0);
		assert.equal(normalizeBadgeCount(Number.NEGATIVE_INFINITY), 0);
	});

	it('floors positive decimals and caps at MAX_BADGE_COUNT', () => {
		assert.equal(normalizeBadgeCount(4.9), 4);
		assert.equal(normalizeBadgeCount(12), 12);
		assert.equal(normalizeBadgeCount(MAX_BADGE_COUNT + 50), MAX_BADGE_COUNT);
	});
});

describe('countDueAndMissing', () => {
	it('sums missing and upcoming counts on visible courses only', () => {
		const total = countDueAndMissing([
			{ missing_count: 2, upcoming_count: 1 },
			{ missing_count: 1, upcoming_count: 0, hidden: false },
			{ missing_count: 5, upcoming_count: 4, hidden: true },
			{}
		]);
		assert.equal(total, 4);
	});

	it('ignores negative, non-finite, and fractional noise', () => {
		const total = countDueAndMissing([
			{ missing_count: -2, upcoming_count: Number.NaN },
			{ missing_count: Number.POSITIVE_INFINITY, upcoming_count: 2.8 }
		]);
		assert.equal(total, 2);
	});

	it('returns 0 for an empty list or all-hidden courses', () => {
		assert.equal(countDueAndMissing([]), 0);
		assert.equal(countDueAndMissing([{ missing_count: 3, hidden: true }]), 0);
	});
});

describe('applyAppBadge', () => {
	it('calls setAppBadge for positive counts and returns true', async () => {
		let received: number | undefined;
		const nav: BadgeNavigator = {
			setAppBadge: async (n) => {
				received = n;
			},
			clearAppBadge: async () => {
				throw new Error('should not clear');
			}
		};
		assert.equal(await applyAppBadge(3, nav), true);
		assert.equal(received, 3);
	});

	it('calls clearAppBadge when normalized count is 0 and returns true', async () => {
		let cleared = false;
		const nav: BadgeNavigator = {
			setAppBadge: async () => {
				throw new Error('should not set');
			},
			clearAppBadge: async () => {
				cleared = true;
			}
		};
		assert.equal(await applyAppBadge(0, nav), true);
		assert.equal(cleared, true);
		cleared = false;
		assert.equal(await applyAppBadge(-5, nav), true);
		assert.equal(cleared, true);
	});

	it('returns false when Badging API methods are missing', async () => {
		assert.equal(await applyAppBadge(2, {}), false);
		assert.equal(await applyAppBadge(0, {}), false);
	});

	it('swallows permission or platform rejections and returns false', async () => {
		const nav: BadgeNavigator = {
			setAppBadge: async () => {
				throw new Error('NotAllowedError');
			},
			clearAppBadge: async () => {
				throw new Error('NotAllowedError');
			}
		};
		assert.equal(await applyAppBadge(2, nav), false);
		assert.equal(await applyAppBadge(0, nav), false);
	});
});

describe('formatBadgedTitle', () => {
	it('adds a "(N) " prefix for positive counts without duplicating it', () => {
		assert.equal(formatBadgedTitle('Classes — Raven', 3), '(3) Classes — Raven');
		assert.equal(formatBadgedTitle('(1) Classes — Raven', 5), '(5) Classes — Raven');
	});

	it('strips any existing "(N) " prefix when count is 0', () => {
		assert.equal(formatBadgedTitle('(4) Classes — Raven', 0), 'Classes — Raven');
		assert.equal(formatBadgedTitle('Classes — Raven', 0), 'Classes — Raven');
	});
});
