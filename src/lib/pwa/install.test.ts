import assert from 'node:assert/strict';
import { test } from 'node:test';
import { detectInstallPlatform, installGuide, type InstallEnv } from './install.ts';

const UA = {
	iphoneSafari:
		'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1',
	iphoneChrome:
		'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/130.0.0.0 Mobile/15E148 Safari/604.1',
	iphoneFirefox:
		'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) FxiOS/130.0 Mobile/15E148 Safari/605.1.15',
	ipadSafari:
		'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15',
	macSafari:
		'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15',
	macChrome:
		'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36',
	winEdge:
		'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36 Edg/130.0.0.0',
	androidChrome:
		'Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Mobile Safari/537.36',
	androidFirefox: 'Mozilla/5.0 (Android 15; Mobile; rv:130.0) Gecko/130.0 Firefox/130.0',
	winFirefox: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:130.0) Gecko/20100101 Firefox/130.0'
};

function env(userAgent: string, over: Partial<InstallEnv> = {}): InstallEnv {
	return { userAgent, maxTouchPoints: 0, standalone: false, canPrompt: false, ...over };
}

test('an installed app is standalone, whatever the browser', () => {
	assert.equal(detectInstallPlatform(env(UA.iphoneSafari, { standalone: true, maxTouchPoints: 5 })), 'standalone');
	assert.equal(detectInstallPlatform(env(UA.macChrome, { standalone: true, canPrompt: true })), 'standalone');
});

test('Safari on iPhone and iPad needs Share, then Add to Home Screen', () => {
	assert.equal(detectInstallPlatform(env(UA.iphoneSafari, { maxTouchPoints: 5 })), 'ios-safari');
	// iPadOS reports a Mac user agent but has a touch screen.
	assert.equal(detectInstallPlatform(env(UA.ipadSafari, { maxTouchPoints: 5 })), 'ios-safari');
});

test('other browsers on iPhone and iPad send the student to Safari', () => {
	assert.equal(detectInstallPlatform(env(UA.iphoneChrome, { maxTouchPoints: 5 })), 'ios-other');
	assert.equal(detectInstallPlatform(env(UA.iphoneFirefox, { maxTouchPoints: 5 })), 'ios-other');
});

test('Safari on a Mac uses File, then Add to Dock; a Mac has no touch screen', () => {
	assert.equal(detectInstallPlatform(env(UA.macSafari)), 'mac-safari');
});

test('Chrome, Edge and Android use the real prompt once the browser offers it', () => {
	assert.equal(detectInstallPlatform(env(UA.macChrome, { canPrompt: true })), 'chromium-prompt');
	assert.equal(detectInstallPlatform(env(UA.winEdge, { canPrompt: true })), 'chromium-prompt');
	assert.equal(detectInstallPlatform(env(UA.androidChrome, { maxTouchPoints: 5, canPrompt: true })), 'chromium-prompt');
});

test('Chromium without a prompt falls back to the browser menu', () => {
	assert.equal(detectInstallPlatform(env(UA.macChrome)), 'chromium-manual');
	assert.equal(detectInstallPlatform(env(UA.winEdge)), 'chromium-manual');
	assert.equal(detectInstallPlatform(env(UA.androidFirefox, { maxTouchPoints: 5 })), 'chromium-manual');
});

test('Firefox on a computer can’t install', () => {
	assert.equal(detectInstallPlatform(env(UA.winFirefox)), 'other');
});

test('iPhone and iPad steps say push needs the Home Screen', () => {
	for (const platform of ['ios-safari', 'ios-other'] as const) {
		const guide = installGuide(platform);
		assert.match(guide.note ?? '', /Notifications on iPhone and iPad only work/);
		assert.ok(guide.steps.some((s) => /Add to Home Screen/.test(s)));
	}
	assert.match(installGuide('ios-other').steps[0], /Safari/);
});

test('every platform has a lead, and only installable ones have steps', () => {
	for (const platform of [
		'standalone',
		'ios-safari',
		'ios-other',
		'mac-safari',
		'chromium-prompt',
		'chromium-manual',
		'other'
	] as const) {
		const guide = installGuide(platform);
		assert.ok(guide.lead.endsWith('.'));
		if (platform === 'standalone') assert.equal(guide.steps.length, 0);
		else assert.ok(guide.steps.length > 0);
	}
	assert.match(installGuide('mac-safari').steps[0], /File, then Add to Dock/);
});
