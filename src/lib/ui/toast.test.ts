import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
	clampToastDuration,
	TOAST_DEFAULT_MS,
	TOAST_MAX_MS,
	TOAST_MIN_MS,
	TOAST_RESUME_MIN_MS,
	ToastController,
	type ToastState,
	type ToastTimers
} from './toast.ts';

/** A fake clock: timers fire only when the test advances time. */
function fakeClock() {
	let now = 1_000;
	let seq = 0;
	const pending = new Map<number, { at: number; fn: () => void }>();
	const timers: ToastTimers = {
		setTimeout(fn, ms) {
			const id = ++seq;
			pending.set(id, { at: now + ms, fn });
			return id;
		},
		clearTimeout(handle) {
			pending.delete(handle as number);
		},
		now: () => now
	};
	return {
		timers,
		pendingCount: () => pending.size,
		advance(ms: number) {
			const target = now + ms;
			for (;;) {
				const due = [...pending.entries()].filter(([, t]) => t.at <= target).sort((a, b) => a[1].at - b[1].at)[0];
				if (!due) break;
				pending.delete(due[0]);
				now = due[1].at;
				due[1].fn();
			}
			now = target;
		}
	};
}

function setup() {
	const clock = fakeClock();
	const seen: (ToastState | null)[] = [];
	const toast = new ToastController((s) => seen.push(s), clock.timers);
	return { clock, seen, toast };
}

test('default duration is 6 s, inside the 4–8 s range', () => {
	assert.equal(TOAST_DEFAULT_MS, 6000);
	assert.ok(TOAST_DEFAULT_MS >= TOAST_MIN_MS && TOAST_DEFAULT_MS <= TOAST_MAX_MS);
	assert.equal(clampToastDuration(undefined), 6000);
	assert.equal(clampToastDuration(500), 4000);
	assert.equal(clampToastDuration(60_000), 8000);
	assert.equal(clampToastDuration(Number.NaN), 6000);
	assert.equal(clampToastDuration(5000), 5000);
});

test('a toast shows its message and closes after 6 s', () => {
	const { clock, toast } = setup();
	toast.show({ message: 'Hidden.', undoLabel: 'Undo', onUndo: () => {} });
	assert.equal(toast.current?.message, 'Hidden.');
	assert.equal(toast.current?.undoLabel, 'Undo');
	clock.advance(5999);
	assert.ok(toast.current);
	clock.advance(1);
	assert.equal(toast.current, null);
	assert.equal(clock.pendingCount(), 0);
});

test('at most one action: no onUndo means no action; the label defaults to Undo', () => {
	const { toast } = setup();
	toast.show({ message: 'Shown.' });
	assert.equal(toast.current?.undoLabel, null);
	toast.show({ message: 'Shown.', onUndo: () => {} });
	assert.equal(toast.current?.undoLabel, 'Undo');
});

test('Undo runs onUndo once, closes the toast and never runs onExpire', () => {
	const { clock, toast } = setup();
	let undone = 0;
	let expired = 0;
	toast.show({ message: 'Hidden.', onUndo: () => void undone++, onExpire: () => void expired++ });
	toast.undo();
	toast.undo(); // double press
	assert.equal(toast.current, null);
	assert.equal(undone, 1);
	clock.advance(10_000);
	assert.equal(expired, 0);
	assert.equal(undone, 1);
});

test('Undo after the toast timed out does nothing', () => {
	const { clock, toast } = setup();
	let undone = 0;
	toast.show({ message: 'Hidden.', onUndo: () => void undone++ });
	clock.advance(6000);
	toast.undo();
	assert.equal(undone, 0);
});

test('a new toast replaces the old one and cancels its timer', () => {
	const { clock, toast } = setup();
	const log: string[] = [];
	const first = toast.show({ message: 'Hidden.', onUndo: () => void log.push('undo1'), onExpire: () => void log.push('expire1') });
	clock.advance(4000);
	const second = toast.show({ message: 'Shown.', onUndo: () => void log.push('undo2') });
	assert.notEqual(first, second);
	assert.equal(toast.current?.message, 'Shown.');
	// The first toast's old deadline (2 s from now) must not close the second.
	clock.advance(3000);
	assert.equal(toast.current?.message, 'Shown.');
	assert.equal(clock.pendingCount(), 1);
	clock.advance(3000);
	assert.equal(toast.current, null);
	// Replacing ended the first toast without Undo, once.
	assert.deepEqual(log, ['expire1']);
});

test('manual dismiss closes the toast without Undo and runs onExpire once', () => {
	const { clock, toast } = setup();
	let expired = 0;
	let undone = 0;
	toast.show({ message: 'Dismissed.', onUndo: () => void undone++, onExpire: () => void expired++ });
	toast.dismiss();
	toast.dismiss();
	clock.advance(10_000);
	assert.equal(toast.current, null);
	assert.equal(expired, 1);
	assert.equal(undone, 0);
	assert.equal(clock.pendingCount(), 0);
});

test('dismiss(id) only closes that toast', () => {
	const { toast } = setup();
	const first = toast.show({ message: 'Hidden.', onUndo: () => {} });
	toast.show({ message: 'Dismissed.', onUndo: () => {} });
	toast.dismiss(first);
	assert.equal(toast.current?.message, 'Dismissed.');
	toast.dismiss(toast.current?.id);
	assert.equal(toast.current, null);
});

test('hover holds the clock and release resumes with what was left', () => {
	const { clock, toast, seen } = setup();
	toast.show({ message: 'Hidden.', onUndo: () => {} });
	clock.advance(2000); // 4 s left
	toast.pause('hover');
	assert.equal(toast.current?.held, true);
	clock.advance(60_000);
	assert.ok(toast.current, 'held toasts stay');
	assert.equal(clock.pendingCount(), 0);
	toast.resume('hover');
	assert.equal(toast.current?.held, false);
	clock.advance(3999);
	assert.ok(toast.current);
	clock.advance(1);
	assert.equal(toast.current, null);
	assert.equal(seen.at(-1), null);
});

test('after a hold, at least 2 s are left', () => {
	const { clock, toast } = setup();
	toast.show({ message: 'Hidden.', onUndo: () => {} });
	clock.advance(5800); // 200 ms left
	toast.pause('focus');
	toast.resume('focus');
	clock.advance(TOAST_RESUME_MIN_MS - 1);
	assert.ok(toast.current);
	clock.advance(1);
	assert.equal(toast.current, null);
});

test('hover and focus are separate holds: the clock restarts only when both are released', () => {
	const { clock, toast } = setup();
	toast.show({ message: 'Hidden.', onUndo: () => {} });
	toast.pause('hover');
	toast.pause('focus');
	toast.resume('hover');
	clock.advance(60_000);
	assert.ok(toast.current, 'still held by focus');
	toast.resume('focus');
	clock.advance(6000);
	assert.equal(toast.current, null);
	// Releasing a hold that was never taken is harmless.
	toast.show({ message: 'Shown.', onUndo: () => {} });
	toast.resume('hover');
	clock.advance(5999);
	assert.ok(toast.current);
});

test('pausing with no toast does nothing', () => {
	const { toast } = setup();
	toast.pause('hover');
	toast.resume('hover');
	assert.equal(toast.current, null);
});

test('delayed commit: Undo cancels the pending send', () => {
	const { clock, toast } = setup();
	const sent: string[] = [];
	toast.show({ message: 'Dismissed.', onUndo: () => {}, onExpire: () => void sent.push('dismiss') });
	clock.advance(3000);
	toast.undo();
	clock.advance(10_000);
	assert.deepEqual(sent, []);
});

test('delayed commit: the send goes out when the toast times out', () => {
	const { clock, toast } = setup();
	const sent: string[] = [];
	toast.show({ message: 'Dismissed.', onUndo: () => {}, onExpire: () => void sent.push('dismiss') });
	clock.advance(5999);
	assert.deepEqual(sent, []);
	clock.advance(1);
	assert.deepEqual(sent, ['dismiss']);
});

test('delayed commit: flush (page leaving) sends at once and only once', () => {
	const { clock, toast } = setup();
	const sent: string[] = [];
	toast.show({ message: 'Dismissed.', onUndo: () => {}, onExpire: () => void sent.push('dismiss') });
	toast.flush();
	toast.flush();
	clock.advance(10_000);
	assert.deepEqual(sent, ['dismiss']);
	assert.equal(toast.current, null);
});

test('cancel drops the toast and its timer without running onExpire or onUndo', () => {
	const { clock, seen, toast } = setup();
	const ran: string[] = [];
	toast.show({ message: 'Dismissed.', onUndo: () => void ran.push('undo'), onExpire: () => void ran.push('expire') });
	toast.cancel();
	toast.cancel();
	toast.undo();
	clock.advance(10_000);
	assert.deepEqual(ran, []);
	assert.equal(toast.current, null);
	assert.equal(clock.pendingCount(), 0);
	assert.equal(seen.at(-1), null);
});

test('delayed commit: a toast that replaces it sends it first', () => {
	const { toast } = setup();
	const sent: string[] = [];
	toast.show({ message: 'Dismissed.', onUndo: () => {}, onExpire: () => void sent.push('dismiss') });
	toast.show({ message: 'Hidden.', onUndo: () => {} });
	assert.deepEqual(sent, ['dismiss']);
});

test('a throwing or rejecting callback does not break the controller', async () => {
	const { toast } = setup();
	toast.show({
		message: 'Hidden.',
		onUndo: () => {
			throw new Error('boom');
		}
	});
	assert.doesNotThrow(() => toast.undo());
	toast.show({ message: 'Hidden.', onUndo: () => Promise.reject(new Error('later')) });
	assert.doesNotThrow(() => toast.undo());
	// Give an unhandled rejection a chance to surface (it would fail the run).
	await new Promise((resolve) => setTimeout(resolve, 5));
	assert.equal(toast.current, null);
});

test('a callback that shows another toast is not clobbered', () => {
	const { toast } = setup();
	toast.show({
		message: 'Hidden.',
		onUndo: () => {
			toast.show({ message: 'Shown.', onUndo: () => {} });
		}
	});
	toast.undo();
	assert.equal(toast.current?.message, 'Shown.');
});

test('secondary action label requires both onSecondary and non-empty secondaryLabel', () => {
	const { toast } = setup();
	toast.show({ message: 'Ignored.', secondaryLabel: 'Ignore similar' });
	assert.equal(toast.current?.secondaryLabel, null);

	toast.show({ message: 'Ignored.', secondaryLabel: '   ', onSecondary: () => {} });
	assert.equal(toast.current?.secondaryLabel, null);

	toast.show({
		message: 'Ignored.',
		secondaryLabel: 'Ignore similar',
		onSecondary: () => {},
		undoLabel: 'Undo',
		onUndo: () => {}
	});
	assert.equal(toast.current?.secondaryLabel, 'Ignore similar');
	assert.equal(toast.current?.undoLabel, 'Undo');
});

test('secondary() runs onSecondary once, clears toast, and cancels onUndo and onExpire', () => {
	const { clock, toast } = setup();
	const ran: string[] = [];
	toast.show({
		message: 'Ignored.',
		secondaryLabel: 'Ignore similar',
		onSecondary: () => void ran.push('secondary'),
		undoLabel: 'Undo',
		onUndo: () => void ran.push('undo'),
		onExpire: () => void ran.push('expire')
	});
	toast.secondary();
	toast.secondary(); // double press
	toast.undo(); // already closed
	clock.advance(10_000);
	assert.equal(toast.current, null);
	assert.equal(clock.pendingCount(), 0);
	assert.deepEqual(ran, ['secondary']);
});

test('undo() alongside secondary() runs only onUndo and cancels onSecondary and onExpire', () => {
	const { clock, toast } = setup();
	const ran: string[] = [];
	toast.show({
		message: 'Ignored.',
		secondaryLabel: 'Ignore similar',
		onSecondary: () => void ran.push('secondary'),
		undoLabel: 'Undo',
		onUndo: () => void ran.push('undo'),
		onExpire: () => void ran.push('expire')
	});
	toast.undo();
	toast.secondary();
	clock.advance(10_000);
	assert.equal(toast.current, null);
	assert.deepEqual(ran, ['undo']);
});

test('secondary() handles throwing, rejecting, and re-entrant callbacks safely', async () => {
	const { toast } = setup();
	toast.show({
		message: 'Ignored.',
		secondaryLabel: 'Ignore similar',
		onSecondary: () => {
			throw new Error('boom');
		}
	});
	assert.doesNotThrow(() => toast.secondary());
	assert.equal(toast.current, null);

	toast.show({
		message: 'Ignored.',
		secondaryLabel: 'Ignore similar',
		onSecondary: () => Promise.reject(new Error('later'))
	});
	assert.doesNotThrow(() => toast.secondary());
	await new Promise((resolve) => setTimeout(resolve, 5));
	assert.equal(toast.current, null);
});

test('a secondary callback that shows another toast is not clobbered', () => {
	const { toast } = setup();
	toast.show({
		message: 'Ignored.',
		secondaryLabel: 'Ignore similar',
		onSecondary: () => {
			toast.show({ message: 'Rule added.', onUndo: () => {} });
		}
	});
	toast.secondary();
	assert.equal(toast.current?.message, 'Rule added.');
});
