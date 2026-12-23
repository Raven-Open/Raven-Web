import assert from 'node:assert/strict';
import { test } from 'node:test';
import { decideBackupCodesLeave } from './backupCodes.ts';

test('allows leaving when no backup codes are displayed', () => {
	for (const willUnload of [false, true]) {
		assert.equal(
			decideBackupCodesLeave({ hasCodes: false, leavingAllowed: false, willUnload }),
			'allow'
		);
	}
});

test('allows leaving through Continue', () => {
	for (const willUnload of [false, true]) {
		assert.equal(
			decideBackupCodesLeave({ hasCodes: true, leavingAllowed: true, willUnload }),
			'allow'
		);
	}
});

test('prompts before in-app navigation while codes are shown', () => {
	assert.equal(
		decideBackupCodesLeave({ hasCodes: true, leavingAllowed: false, willUnload: false }),
		'confirm_in_app'
	);
});

test('cancels unload to trigger the native browser prompt while codes are shown', () => {
	assert.equal(
		decideBackupCodesLeave({ hasCodes: true, leavingAllowed: false, willUnload: true }),
		'cancel_unload'
	);
});
