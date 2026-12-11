import assert from 'node:assert/strict';
import { test } from 'node:test';
import { decodeKey, needsHomeScreen, sameKey } from './helpers.ts';

test('decodeKey reads unpadded base64url', () => {
	assert.deepEqual([...decodeKey('BPv_-w')], [4, 251, 255, 251]);
});

test('sameKey compares the bytes a subscription was made with', () => {
	const key = decodeKey('BPv_-w');
	assert.equal(sameKey(new Uint8Array([4, 251, 255, 251]).buffer, key), true);
	assert.equal(sameKey(new Uint8Array([4, 251, 255, 250]).buffer, key), false);
	assert.equal(sameKey(null, key), false);
});

test('needsHomeScreen is true only for iPhone and iPad in the browser', () => {
	const iphone = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)';
	const mac = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)';
	assert.equal(needsHomeScreen(iphone, 5, false), true);
	assert.equal(needsHomeScreen(iphone, 5, true), false);
	assert.equal(needsHomeScreen(mac, 5, false), true);
	assert.equal(needsHomeScreen(mac, 0, false), false);
	assert.equal(needsHomeScreen('Mozilla/5.0 (Linux; Android 15)', 5, false), false);
});
