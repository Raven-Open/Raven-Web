import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ToastController, type ToastTimers } from '../ui/toast.ts';
import { hideDate, removedMessage, showDate, visibleByDate } from './removal.ts';

test('hiding a date takes its row out of the list, and showing it puts it back', () => {
	const items = [{ date: '2026-12-30' }, { date: '2027-01-06' }];
	const hidden = hideDate({}, '2026-12-30');
	assert.deepEqual(visibleByDate(items, hidden), [{ date: '2027-01-06' }]);
	assert.deepEqual(visibleByDate(items, showDate(hidden, '2026-12-30')), items);
	assert.deepEqual(visibleByDate(items, {}), items);
});

test('hideDate and showDate return new objects and keep other dates hidden', () => {
	const one = hideDate({}, 'a');
	const two = hideDate(one, 'b');
	assert.deepEqual(one, { a: true });
	assert.deepEqual(two, { a: true, b: true });
	assert.deepEqual(showDate(two, 'a'), { b: true });
	assert.deepEqual(two, { a: true, b: true });
	assert.deepEqual(showDate({}, 'x'), {});
});

test('removedMessage is plain', () => {
	assert.equal(removedMessage('Dec 30'), 'Removed Dec 30.');
});

/** The toast pattern Preregistrations uses: the delete goes out only when the toast ends without Undo. */
function fakeTimers() {
	let at = 0;
	const pending = new Map<number, { due: number; fn: () => void }>();
	let nextHandle = 1;
	const timers: ToastTimers = {
		setTimeout(fn, ms) {
			const handle = nextHandle++;
			pending.set(handle, { due: at + ms, fn });
			return handle;
		},
		clearTimeout(handle) {
			pending.delete(handle as number);
		},
		now: () => at
	};
	return {
		timers,
		advance(ms: number) {
			at += ms;
			for (const [handle, t] of [...pending]) {
				if (t.due <= at) {
					pending.delete(handle);
					t.fn();
				}
			}
		}
	};
}

test('the delete is sent after the toast times out, once', () => {
	const clock = fakeTimers();
	const toasts = new ToastController(() => {}, clock.timers);
	const sent: string[] = [];
	toasts.show({ message: removedMessage('Dec 30'), onUndo: () => {}, onExpire: () => void sent.push('2026-12-30') });
	clock.advance(5_000);
	assert.deepEqual(sent, []);
	clock.advance(1_000);
	assert.deepEqual(sent, ['2026-12-30']);
	clock.advance(60_000);
	assert.deepEqual(sent, ['2026-12-30']);
});

test('Undo cancels the delete entirely', () => {
	const clock = fakeTimers();
	const toasts = new ToastController(() => {}, clock.timers);
	const sent: string[] = [];
	let hidden = hideDate({}, '2026-12-30');
	toasts.show({
		message: removedMessage('Dec 30'),
		onUndo: () => {
			hidden = showDate(hidden, '2026-12-30');
		},
		onExpire: () => void sent.push('2026-12-30')
	});
	toasts.undo();
	clock.advance(60_000);
	assert.deepEqual(sent, []);
	assert.deepEqual(hidden, {});
});

test('removing a second one sends the first delete at once instead of dropping it', () => {
	const clock = fakeTimers();
	const toasts = new ToastController(() => {}, clock.timers);
	const sent: string[] = [];
	toasts.show({ message: removedMessage('Dec 30'), onUndo: () => {}, onExpire: () => void sent.push('2026-12-30') });
	toasts.show({ message: removedMessage('Jan 6'), onUndo: () => {}, onExpire: () => void sent.push('2027-01-06') });
	assert.deepEqual(sent, ['2026-12-30']);
	clock.advance(6_000);
	assert.deepEqual(sent, ['2026-12-30', '2027-01-06']);
});

test('leaving the page sends a pending delete', () => {
	const clock = fakeTimers();
	const toasts = new ToastController(() => {}, clock.timers);
	const sent: string[] = [];
	toasts.show({ message: removedMessage('Dec 30'), onUndo: () => {}, onExpire: () => void sent.push('2026-12-30') });
	toasts.flush();
	assert.deepEqual(sent, ['2026-12-30']);
});
