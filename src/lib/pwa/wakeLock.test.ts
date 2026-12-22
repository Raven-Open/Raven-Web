import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { createWakeLockController, type WakeLockSentinelLike } from './wakeLock.ts';

function fakeSentinel() {
	let released = false;
	let releaseCalls = 0;
	const listeners = new Set<() => void>();
	const s: WakeLockSentinelLike = {
		get released() {
			return released;
		},
		async release() {
			releaseCalls += 1;
			released = true;
			for (const l of listeners) l();
		},
		addEventListener(_type, listener) {
			listeners.add(listener);
		},
		removeEventListener(_type, listener) {
			listeners.delete(listener);
		}
	};
	return { sentinel: s, getReleaseCalls: () => releaseCalls };
}

describe('wake lock controller', () => {
	test('acquires while visible and releases on close', async () => {
		const f = fakeSentinel();
		let requests = 0;
		const ctrl = createWakeLockController({
			getWakeLock: () => ({
				request: async () => {
					requests += 1;
					return f.sentinel;
				}
			}),
			isVisible: () => true
		});

		await ctrl.acquire();
		assert.equal(requests, 1);
		assert.equal(ctrl.isHeld(), true);

		await ctrl.release();
		assert.equal(f.getReleaseCalls(), 1);
		assert.equal(ctrl.isHeld(), false);
	});

	test('releases when hidden and re-acquires when visible again while open', async () => {
		let visible = true;
		const sentinels = [fakeSentinel(), fakeSentinel()];
		let idx = 0;
		const ctrl = createWakeLockController({
			getWakeLock: () => ({
				request: async () => sentinels[idx++].sentinel
			}),
			isVisible: () => visible
		});

		await ctrl.acquire();
		assert.equal(ctrl.isHeld(), true);

		visible = false;
		await ctrl.handleVisibilityChange();
		assert.equal(sentinels[0].getReleaseCalls(), 1);
		assert.equal(ctrl.isHeld(), false);

		visible = true;
		await ctrl.handleVisibilityChange();
		assert.equal(idx, 2);
		assert.equal(ctrl.isHeld(), true);

		await ctrl.release();
		visible = false;
		await ctrl.handleVisibilityChange();
		visible = true;
		await ctrl.handleVisibilityChange();
		// Closed: does not re-acquire on visibility return.
		assert.equal(idx, 2);
	});

	test('immediately releases sentinel that resolves after close', async () => {
		let resolveRequest!: (s: WakeLockSentinelLike) => void;
		const f = fakeSentinel();
		const ctrl = createWakeLockController({
			getWakeLock: () => ({
				request: () => new Promise<WakeLockSentinelLike>((r) => (resolveRequest = r))
			}),
			isVisible: () => true
		});

		const pending = ctrl.acquire();
		await ctrl.release();
		resolveRequest(f.sentinel);
		await pending;

		assert.equal(f.getReleaseCalls(), 1);
		assert.equal(ctrl.isHeld(), false);
	});

	test('swallows unsupported or rejected wake lock requests silently', async () => {
		const unsupported = createWakeLockController({
			getWakeLock: () => null,
			isVisible: () => true
		});
		await unsupported.acquire();
		assert.equal(unsupported.isHeld(), false);

		const rejected = createWakeLockController({
			getWakeLock: () => ({
				request: async () => {
					throw new Error('NotAllowedError');
				}
			}),
			isVisible: () => true
		});
		await rejected.acquire();
		assert.equal(rejected.isHeld(), false);
	});
});
