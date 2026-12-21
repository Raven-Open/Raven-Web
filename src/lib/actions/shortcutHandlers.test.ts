import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
	findSearchInput,
	focusSearchInput,
	resolveSyncHandler,
	type FocusableSearchInput
} from './shortcutHandlers.ts';

function fakeInput(opts: { visible?: boolean; disabled?: boolean } = {}): FocusableSearchInput & { focused: number } {
	const visible = opts.visible ?? true;
	const input = {
		disabled: opts.disabled ?? false,
		focused: 0,
		getClientRects: () => ({ length: visible ? 1 : 0 }),
		focus() {
			input.focused += 1;
		}
	};
	return input;
}

describe('resolveSyncHandler', () => {
	it('prefers the page footer sync over the shell sync', () => {
		const pageSync = () => {};
		const shellSync = () => {};
		assert.equal(resolveSyncHandler(pageSync, shellSync), pageSync);
	});

	it('falls back to the shell sync when the page has no own sync', () => {
		const shellSync = () => {};
		assert.equal(resolveSyncHandler(undefined, shellSync), shellSync);
	});

	it('returns undefined when neither handler is provided', () => {
		assert.equal(resolveSyncHandler(undefined, undefined), undefined);
	});
});

describe('findSearchInput / focusSearchInput', () => {
	it('focuses the first visible, enabled search input', () => {
		const hidden = fakeInput({ visible: false });
		const disabled = fakeInput({ disabled: true });
		const first = fakeInput();
		const second = fakeInput();

		assert.equal(findSearchInput([hidden, disabled, first, second]), first);
		assert.equal(focusSearchInput([hidden, disabled, first, second]), true);
		assert.equal(hidden.focused, 0);
		assert.equal(disabled.focused, 0);
		assert.equal(first.focused, 1);
		assert.equal(second.focused, 0);
	});

	it('does nothing and returns false when there are no search inputs', () => {
		assert.equal(findSearchInput([]), null);
		assert.equal(focusSearchInput([]), false);
	});

	it('does nothing and returns false when all search inputs are hidden or disabled', () => {
		const hidden = fakeInput({ visible: false });
		const disabled = fakeInput({ disabled: true });

		assert.equal(findSearchInput([hidden, disabled]), null);
		assert.equal(focusSearchInput([hidden, disabled]), false);
		assert.equal(hidden.focused, 0);
		assert.equal(disabled.focused, 0);
	});
});
