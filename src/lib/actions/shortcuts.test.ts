import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
	ShortcutController,
	hasBrowserModifier,
	isEditableTarget,
	type ShortcutTargetLike
} from './shortcuts.ts';

describe('isEditableTarget', () => {
	it('returns true for input, textarea, and select', () => {
		assert.equal(isEditableTarget({ tagName: 'INPUT' }), true);
		assert.equal(isEditableTarget({ tagName: 'textarea' }), true);
		assert.equal(isEditableTarget({ tagName: 'SELECT' }), true);
	});

	it('returns true for contenteditable elements and their descendants', () => {
		assert.equal(isEditableTarget({ tagName: 'DIV', isContentEditable: true }), true);
		assert.equal(
			isEditableTarget({ tagName: 'DIV', getAttribute: (n) => (n === 'contenteditable' ? 'true' : null) }),
			true
		);
		const parent: ShortcutTargetLike = {
			tagName: 'DIV',
			getAttribute: (n) => (n === 'contenteditable' ? 'true' : null)
		};
		assert.equal(
			isEditableTarget({
				tagName: 'SPAN',
				closest: (sel) => (sel === '[contenteditable]' ? parent : null)
			}),
			true
		);
	});

	it('returns false for non-editable elements and null', () => {
		assert.equal(isEditableTarget(null), false);
		assert.equal(isEditableTarget({ tagName: 'BUTTON' }), false);
		assert.equal(isEditableTarget({ tagName: 'A' }), false);
	});
});

describe('hasBrowserModifier', () => {
	it('detects ctrl, meta, and alt', () => {
		assert.equal(hasBrowserModifier({ ctrlKey: true }), true);
		assert.equal(hasBrowserModifier({ metaKey: true }), true);
		assert.equal(hasBrowserModifier({ altKey: true }), true);
		assert.equal(hasBrowserModifier({}), false);
	});
});

describe('ShortcutController', () => {
	it('handles single-key shortcuts /, s, and ?', () => {
		const ctrl = new ShortcutController();
		assert.deepEqual(ctrl.handleKeydown({ key: '/' }), { type: 'focus-search' });
		assert.deepEqual(ctrl.handleKeydown({ key: 's' }), { type: 'sync' });
		assert.deepEqual(ctrl.handleKeydown({ key: '?', shiftKey: true }), { type: 'toggle-help' });
	});

	it('ignores shortcuts when target is editable or browser modifier is held', () => {
		const ctrl = new ShortcutController();
		assert.equal(ctrl.handleKeydown({ key: '/', target: { tagName: 'INPUT' } }), null);
		assert.equal(ctrl.handleKeydown({ key: 's', ctrlKey: true }), null);
		assert.equal(ctrl.handleKeydown({ key: '?', metaKey: true }), null);
		assert.equal(ctrl.handleKeydown({ key: 'g', altKey: true }), null);
	});

	it('ignores repeated keydown events', () => {
		const ctrl = new ShortcutController();
		assert.equal(ctrl.handleKeydown({ key: 's', repeat: true }), null);
		assert.equal(ctrl.handleKeydown({ key: '/', repeat: true }), null);
		assert.equal(ctrl.handleKeydown({ key: '?', repeat: true }), null);
		assert.equal(ctrl.handleKeydown({ key: 'g', repeat: true }), null);
		assert.equal(ctrl.handleKeydown({ key: 't' }), null);
	});

	it('never intercepts Escape', () => {
		const ctrl = new ShortcutController();
		assert.equal(ctrl.handleKeydown({ key: 'Escape' }), null);
		// Also cancels any pending g chord without intercepting Escape
		assert.equal(ctrl.handleKeydown({ key: 'g' }), null);
		assert.equal(ctrl.handleKeydown({ key: 'Escape' }), null);
		assert.equal(ctrl.handleKeydown({ key: 't' }), null);
	});

	it('handles all g + letter navigation chords', () => {
		const ctrl = new ShortcutController({ now: () => 1000 });
		const cases: Array<[string, string]> = [
			['t', '/home'],
			['c', '/classes'],
			['d', '/classes/due'],
			['f', '/flextime'],
			['a', '/attendance'],
			['m', '/me'],
			['s', '/settings']
		];
		for (const [secondKey, path] of cases) {
			assert.equal(ctrl.handleKeydown({ key: 'g' }), null);
			assert.deepEqual(ctrl.handleKeydown({ key: secondKey }), { type: 'navigate', path });
		}
	});

	it('expires pending g chord after timeout', () => {
		let time = 1000;
		const ctrl = new ShortcutController({ now: () => time, chordTimeoutMs: 1000 });
		assert.equal(ctrl.handleKeydown({ key: 'g' }), null);
		time = 2500;
		// Expired: 's' falls back to single-key sync instead of /settings
		assert.deepEqual(ctrl.handleKeydown({ key: 's' }), { type: 'sync' });
	});

	it('resets pending g chord on unknown second key', () => {
		const ctrl = new ShortcutController({ now: () => 1000 });
		assert.equal(ctrl.handleKeydown({ key: 'g' }), null);
		assert.equal(ctrl.handleKeydown({ key: 'x' }), null);
		// Subsequent 't' should not navigate
		assert.equal(ctrl.handleKeydown({ key: 't' }), null);
	});
});
