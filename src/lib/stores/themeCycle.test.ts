import assert from 'node:assert/strict';
import { test } from 'node:test';
import { nextThemePreference, THEME_OPTIONS, type ThemePreference } from './themeCycle.ts';

function cycle(start: ThemePreference, systemDark: boolean): ThemePreference[] {
	const seen: ThemePreference[] = [start];
	let pref = start;
	for (let i = 0; i < 3; i++) {
		pref = nextThemePreference(pref, systemDark);
		seen.push(pref);
	}
	return seen;
}

test('a light device goes System → Dark → Light → System, so the first tap changes the screen', () => {
	assert.deepEqual(cycle('system', false), ['system', 'dark', 'light', 'system']);
});

test('a dark device goes System → Light → Dark → System', () => {
	assert.deepEqual(cycle('system', true), ['system', 'light', 'dark', 'system']);
});

test('every preference is reachable and leads back to System', () => {
	for (const systemDark of [false, true]) {
		for (const start of THEME_OPTIONS) {
			let pref = start;
			for (let i = 0; i < 3 && pref !== 'system'; i++) pref = nextThemePreference(pref, systemDark);
			assert.equal(pref, 'system');
		}
	}
});
