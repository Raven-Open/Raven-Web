import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { isWifiAutoUpdateAllowed, waitForWorkerActivation } from './updater.ts';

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

class FakeWorker {
	state: string;
	messages: unknown[] = [];
	listeners = new Set<() => void>();
	constructor(state: string) {
		this.state = state;
	}
	postMessage(message: unknown) {
		this.messages.push(message);
	}
	addEventListener(_type: 'statechange', listener: () => void) {
		this.listeners.add(listener);
	}
	removeEventListener(_type: 'statechange', listener: () => void) {
		this.listeners.delete(listener);
	}
	setState(state: string) {
		this.state = state;
		for (const listener of [...this.listeners]) listener();
	}
}

describe('waitForWorkerActivation', () => {
	it('resolves immediately for an already activated worker', async () => {
		const worker = new FakeWorker('activated');
		assert.equal(await waitForWorkerActivation(worker, 1000), 'activated');
		assert.equal(worker.listeners.size, 0);
	});

	it('waits through installing and installed, nudging a waiting worker once', async () => {
		const worker = new FakeWorker('installing');
		const result = waitForWorkerActivation(worker, 1000);
		worker.setState('installed');
		worker.setState('installed');
		assert.deepEqual(worker.messages, [{ type: 'SKIP_WAITING' }]);
		worker.setState('activating');
		worker.setState('activated');
		assert.equal(await result, 'activated');
		assert.equal(worker.listeners.size, 0);
	});

	it('resolves when the install fails', async () => {
		const worker = new FakeWorker('installing');
		const result = waitForWorkerActivation(worker, 1000);
		worker.setState('redundant');
		assert.equal(await result, 'redundant');
	});

	it('gives up after the timeout and detaches its listener', async () => {
		const worker = new FakeWorker('installing');
		assert.equal(await waitForWorkerActivation(worker, 10), 'timeout');
		assert.equal(worker.listeners.size, 0);
	});
});
