import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loginPath, safeRedirect } from './redirect.ts';

test('the login page remembers the page the student wanted', () => {
	assert.equal(loginPath('/classes/abc?tab=1'), '/login?redirect=%2Fclasses%2Fabc%3Ftab%3D1');
	assert.equal(loginPath('/'), '/login');
	assert.equal(loginPath('/login?redirect=%2Fflextime'), '/login?redirect=%2Fflextime');
});

test('only pages inside Raven are redirected to', () => {
	assert.equal(safeRedirect('/flextime'), '/flextime');
	for (const bad of [null, '', 'https://evil.example', '//evil.example', '/\\evil.example', '/..//evil.example', '/login']) {
		assert.equal(safeRedirect(bad), null, String(bad));
	}
});
