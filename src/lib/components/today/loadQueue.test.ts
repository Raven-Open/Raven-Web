import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { TrailingReloadQueue } from './loadQueue.ts';

interface Deferred<T> {
	promise: Promise<T>;
	resolve: (value: T) => void;
	reject: (err: unknown) => void;
}

function deferred<T>(): Deferred<T> {
	let resolve!: (value: T) => void;
	let reject!: (err: unknown) => void;
	const promise = new Promise<T>((res, rej) => {
		resolve = res;
		reject = rej;
	});
	return { promise, resolve, reject };
}

describe('TrailingReloadQueue', () => {
	test('uses cache on non-forced load and bypasses cache when forced', async () => {
		const queue = new TrailingReloadQueue<string>();
		let calls = 0;

		const cached = await queue.run({
			force: false,
			canUseCache: () => 'cached',
			execute: async () => {
				calls += 1;
				return 'live';
			}
		});
		assert.equal(cached, 'cached');
		assert.equal(calls, 0);

		const forced = await queue.run({
			force: true,
			canUseCache: () => 'cached',
			execute: async () => {
				calls += 1;
				return 'live';
			}
		});
		assert.equal(forced, 'live');
		assert.equal(calls, 1);
		assert.equal(queue.loadSeq, 1);
		assert.equal(queue.lastCompletedStartSeq, 1);
	});

	test('queues one trailing forced reload and never returns the stale in-flight response', async () => {
		const queue = new TrailingReloadQueue<string>();
		const d1 = deferred<string | null>();
		const d2 = deferred<string | null>();
		const starts: { seq: number; reapply: boolean }[] = [];

		const execute = ({ reapply, startSeq }: { reapply: boolean; startSeq: number }) => {
			starts.push({ seq: startSeq, reapply });
			return startSeq === 1 ? d1.promise : d2.promise;
		};

		const p1 = queue.run({ force: true, execute });
		// Non-forced load shares the in-flight request.
		const pNonForced = queue.run({ force: false, execute });
		assert.equal(pNonForced, p1);

		// Two forced reapply reloads coalesce into ONE trailing reload.
		const p2 = queue.run({ force: true, reapply: true, execute });
		const p3 = queue.run({ force: true, reapply: true, execute });
		assert.equal(p2, p3);
		assert.notEqual(p2, p1);
		assert.equal(starts.length, 1);

		d1.resolve('stale-1');
		assert.equal(await p1, 'stale-1');
		assert.equal(queue.lastCompletedStartSeq, 1);

		// Wait a microtask for finally() to kick off trailing reload.
		await Promise.resolve();
		assert.deepEqual(starts, [
			{ seq: 1, reapply: false },
			{ seq: 2, reapply: true }
		]);

		d2.resolve('fresh-2');
		assert.equal(await p2, 'fresh-2');
		assert.equal(await p3, 'fresh-2');
		assert.equal(queue.lastCompletedStartSeq, 2);
		assert.equal(queue.isInflight, false);
		assert.equal(queue.hasQueued, false);
	});

	test('promotes queued reapply reload to full live load if any waiter omits reapply', async () => {
		const queue = new TrailingReloadQueue<string>();
		const d1 = deferred<string | null>();
		const d2 = deferred<string | null>();
		const reapplyFlags: boolean[] = [];

		const execute = ({ reapply, startSeq }: { reapply: boolean; startSeq: number }) => {
			reapplyFlags.push(reapply);
			return startSeq === 1 ? d1.promise : d2.promise;
		};

		const p1 = queue.run({ force: true, execute });
		const p2 = queue.run({ force: true, reapply: true, execute });
		const p3 = queue.run({ force: true, reapply: false, execute });
		const p4 = queue.run({ force: true, reapply: true, execute });
		assert.equal(p2, p3);
		assert.equal(p3, p4);

		d1.resolve('first');
		await p1;
		await Promise.resolve();

		assert.deepEqual(reapplyFlags, [false, false]);
		d2.resolve('second');
		assert.equal(await p2, 'second');
	});

	test('failed request does not advance lastCompletedStartSeq, and trailing reload still runs', async () => {
		const queue = new TrailingReloadQueue<string>();
		const d1 = deferred<string | null>();
		const d2 = deferred<string | null>();
		const execute = ({ startSeq }: { startSeq: number }) =>
			startSeq === 1 ? d1.promise : d2.promise;

		const p1 = queue.run({ force: true, execute });
		const p2 = queue.run({ force: true, reapply: true, execute });

		d1.resolve(null);
		assert.equal(await p1, null);
		assert.equal(queue.lastCompletedStartSeq, 0);

		await Promise.resolve();
		d2.resolve('recovered');
		assert.equal(await p2, 'recovered');
		assert.equal(queue.lastCompletedStartSeq, 2);
	});

	test('reset resolves queued waiters with null and ignores stale completions', async () => {
		const queue = new TrailingReloadQueue<string>();
		const d1 = deferred<string | null>();
		const p1 = queue.run({ force: true, execute: () => d1.promise });
		const p2 = queue.run({ force: true, reapply: true, execute: () => Promise.resolve('after') });

		queue.reset();
		assert.equal(await p2, null);

		d1.resolve('stale');
		assert.equal(await p1, null);
		assert.equal(queue.lastCompletedStartSeq, 0);
	});
});
