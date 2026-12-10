import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { isWifiAutoUpdateAllowed } from './updater.ts';

describe('isWifiAutoUpdateAllowed', () => {
	it('allows wifi and ethernet when online', () => {
		assert.equal(isWifiAutoUpdateAllowed({ type: 'wifi', saveData: false }, true), true);
		assert.equal(isWifiAutoUpdateAllowed({ type: 'ethernet', saveData: false }, true), true);
	});

	it('blocks cellular and data-saver connections', () => {
		assert.equal(isWifiAutoUpdateAllowed({ type: 'cellular', saveData: false }, true), false);
		assert.equal(isWifiAutoUpdateAllowed({ type: 'wifi', saveData: true }, true), false);
		assert.equal(isWifiAutoUpdateAllowed({ saveData: true }, true), false);
	});

	it('blocks when offline', () => {
		assert.equal(isWifiAutoUpdateAllowed({ type: 'wifi', saveData: false }, false), false);
	});

	it('falls back to allowing when connection.type is unavailable and online', () => {
		assert.equal(isWifiAutoUpdateAllowed(undefined, true), true);
		assert.equal(isWifiAutoUpdateAllowed({ type: 'unknown', saveData: false }, true), true);
	});
});
