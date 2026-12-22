import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
	canApplyNow,
	createUpdater,
	decideUpdate,
	isWifiAutoUpdateAllowed,
	waitForWorkerActivation,
	type NetworkConnectionLike,
	type UpdateDecision,
	type UpdaterDeps,
	type UpdaterState,
	type UpdateTrigger
} from './updater.ts';
import { parseRelease } from './release.ts';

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

const v = (release: number, sha = 'abc123') => `r${release}-${sha}-20261221-1449-u3`;

describe('parseRelease', () => {
	it('reads the leading r<number>', () => {
		assert.equal(parseRelease('r1-0123456789ab-20261221-1449-u3'), 1);
		assert.equal(parseRelease('r42-0123456789ab'), 42);
		assert.equal(parseRelease('r7'), 7);
	});

	it('treats builds from before releases as release 0', () => {
		assert.equal(parseRelease('0123456789ab-20261221-1449-u3'), 0);
		assert.equal(parseRelease('abc'), 0);
		assert.equal(parseRelease('rabc-1'), 0);
		assert.equal(parseRelease('release-3'), 0);
		assert.equal(parseRelease(''), 0);
		assert.equal(parseRelease(null), 0);
		assert.equal(parseRelease(undefined), 0);
	});
});

const wifi: NetworkConnectionLike = { type: 'wifi', saveData: false };
const cellular: NetworkConnectionLike = { type: 'cellular', saveData: false };
const dataSaver: NetworkConnectionLike = { type: 'wifi', saveData: true };

function decide(
	behind: number,
	connection: NetworkConnectionLike | undefined,
	online: boolean,
	trigger: UpdateTrigger = 'poll',
	guard: string | null = null
): UpdateDecision {
	return decideUpdate({
		current: v(10),
		remote: v(10 + behind),
		connection,
		online,
		trigger,
		guard
	});
}

describe('decideUpdate', () => {
	it('does nothing for the same version string', () => {
		for (const trigger of ['launch', 'poll', 'visible', 'refused'] as const) {
			assert.deepEqual(decideUpdate({ current: v(10), remote: v(10), connection: wifi, online: true, trigger, guard: null }), {
				kind: 'none',
				reason: 'same'
			});
		}
	});

	it('treats a newer build of the same release as a quiet update', () => {
		const d = decideUpdate({ current: v(10, 'aaa'), remote: v(10, 'bbb'), connection: wifi, online: true, trigger: 'poll', guard: null });
		assert.deepEqual(d, { kind: 'quiet' });
	});

	it('0, 1 and 3 releases behind: quiet on Wi-Fi, nothing on cellular, Data Saver or offline', () => {
		for (const behind of [0, 1, 3]) {
			const same = behind === 0 ? v(10, 'zzz') : null;
			const run = (c: NetworkConnectionLike | undefined, online: boolean) =>
				decideUpdate({ current: v(10), remote: same ?? v(10 + behind), connection: c, online, trigger: 'poll', guard: null });
			assert.deepEqual(run(wifi, true), { kind: 'quiet' }, `wifi ${behind}`);
			assert.deepEqual(run(undefined, true), { kind: 'quiet' }, `no connection info ${behind}`);
			assert.deepEqual(run(cellular, true), { kind: 'none', reason: 'metered' }, `cellular ${behind}`);
			assert.deepEqual(run(dataSaver, true), { kind: 'none', reason: 'metered' }, `data saver ${behind}`);
			assert.deepEqual(run(wifi, false), { kind: 'none', reason: 'offline' }, `offline ${behind}`);
		}
	});

	it('4 releases behind is forced on any connection, never offline', () => {
		for (const c of [wifi, cellular, dataSaver, undefined]) {
			assert.deepEqual(decide(4, c, true), { kind: 'forced', immediate: false });
		}
		assert.deepEqual(decide(4, wifi, false), { kind: 'none', reason: 'offline' });
		assert.deepEqual(decide(40, cellular, true), { kind: 'forced', immediate: false });
	});

	it('a forced update shows immediately at launch and after a 426, not on poll or visible', () => {
		assert.deepEqual(decide(4, cellular, true, 'launch'), { kind: 'forced', immediate: true });
		assert.deepEqual(decide(4, cellular, true, 'refused'), { kind: 'forced', immediate: true });
		assert.deepEqual(decide(4, cellular, true, 'poll'), { kind: 'forced', immediate: false });
		assert.deepEqual(decide(4, cellular, true, 'visible'), { kind: 'forced', immediate: false });
	});

	it('a quiet update at launch is still quiet', () => {
		assert.deepEqual(decide(1, wifi, true, 'launch'), { kind: 'quiet' });
	});

	it('a 426 forces an update even when the release gap is within the window', () => {
		assert.deepEqual(decide(1, cellular, true, 'refused'), { kind: 'forced', immediate: true });
	});

	it('a build from before releases is release 0, so it is forced once the window passes it', () => {
		const d = decideUpdate({ current: 'abc-20261220', remote: v(4), connection: wifi, online: true, trigger: 'poll', guard: null });
		assert.deepEqual(d, { kind: 'forced', immediate: false });
		const near = decideUpdate({ current: 'abc-20261220', remote: v(3), connection: wifi, online: true, trigger: 'poll', guard: null });
		assert.deepEqual(near, { kind: 'quiet' });
	});

	it('ignores a remote that is older than this build', () => {
		assert.deepEqual(decide(-1, wifi, true), { kind: 'none', reason: 'older' });
	});

	it('the reload guard stops a loop towards a version this session already reloaded to', () => {
		assert.deepEqual(decide(4, wifi, true, 'launch', v(14)), { kind: 'none', reason: 'guarded' });
		assert.deepEqual(decide(1, wifi, true, 'poll', v(11)), { kind: 'none', reason: 'guarded' });
		assert.deepEqual(decide(4, wifi, true, 'launch', v(13)), { kind: 'forced', immediate: true });
	});
});

describe('canApplyNow', () => {
	const quiet: UpdateDecision = { kind: 'quiet' };
	const forced: UpdateDecision = { kind: 'forced', immediate: false };
	const forcedNow: UpdateDecision = { kind: 'forced', immediate: true };

	it('never reloads a visible page for a quiet or non-immediate forced update', () => {
		assert.equal(canApplyNow(quiet, { visible: true, navigating: false }), false);
		assert.equal(canApplyNow(forced, { visible: true, navigating: false }), false);
	});

	it('applies when the page is hidden or the student is navigating', () => {
		for (const d of [quiet, forced, forcedNow]) {
			assert.equal(canApplyNow(d, { visible: false, navigating: false }), true);
			assert.equal(canApplyNow(d, { visible: true, navigating: true }), true);
		}
	});

	it('applies an immediate forced update to a visible page', () => {
		assert.equal(canApplyNow(forcedNow, { visible: true, navigating: false }), true);
	});

	it('never applies when there is nothing to apply', () => {
		assert.equal(canApplyNow({ kind: 'none', reason: 'same' }, { visible: false, navigating: true }), false);
	});
});

class Harness {
	remote: string | null;
	visible = true;
	online = true;
	connection: NetworkConnectionLike | undefined = wifi;
	clock = 1_000_000;
	guard: string | null = null;
	remembered: string[] = [];
	states: UpdaterState[] = [];
	reloads: (string | null)[] = [];
	installs = 0;
	fetches = 0;
	timers: { fn: () => void; ms: number; live: boolean }[] = [];
	installGate: Promise<void> = Promise.resolve();
	updater: ReturnType<typeof createUpdater>;

	constructor(current: string, remote: string | null) {
		this.remote = remote;
		const deps: UpdaterDeps = {
			currentVersion: current,
			fetchRemoteVersion: async () => {
				this.fetches += 1;
				return this.remote;
			},
			getConnection: () => this.connection,
			isOnline: () => this.online,
			isVisible: () => this.visible,
			now: () => this.clock,
			guard: { get: () => this.guard, set: (version) => (this.guard = version) },
			rememberVersion: (version) => this.remembered.push(version),
			installWorker: async () => {
				this.installs += 1;
				await this.installGate;
			},
			reload: (href) => this.reloads.push(href),
			onState: (state) => this.states.push(state),
			later: (fn, ms) => {
				const timer = { fn, ms, live: true };
				this.timers.push(timer);
				return () => (timer.live = false);
			}
		};
		this.updater = createUpdater(deps);
	}
}

describe('createUpdater', () => {
	it('does nothing when the version is unchanged', async () => {
		const h = new Harness(v(10), v(10));
		await h.updater.check('launch');
		assert.deepEqual(h.reloads, []);
		assert.equal(h.installs, 0);
		assert.deepEqual(h.states, []);
	});

	it('a quiet update on a visible page waits: "ready", no install, no reload', async () => {
		const h = new Harness(v(10), v(11));
		await h.updater.check('launch');
		assert.deepEqual(h.states, ['ready']);
		assert.equal(h.installs, 0);
		assert.deepEqual(h.reloads, []);
	});

	it('applies the pending update when the page becomes hidden', async () => {
		const h = new Harness(v(10), v(11));
		await h.updater.check('visible');
		h.visible = false;
		h.updater.pageHidden();
		await new Promise((r) => setImmediate(r));
		assert.equal(h.installs, 1);
		assert.deepEqual(h.reloads, [null]);
		assert.equal(h.guard, v(11));
		assert.deepEqual(h.remembered, [v(11)]);
	});

	it('hiding the page with nothing pending does nothing', async () => {
		const h = new Harness(v(10), v(10));
		await h.updater.check('launch');
		h.visible = false;
		h.updater.pageHidden();
		await new Promise((r) => setImmediate(r));
		assert.deepEqual(h.reloads, []);
	});

	it('applies on the next navigation, loading the destination and holding the navigation', async () => {
		const h = new Harness(v(10), v(11));
		await h.updater.check('launch');
		assert.equal(h.updater.navigating('/classes'), true);
		await new Promise((r) => setImmediate(r));
		assert.deepEqual(h.reloads, ['/classes']);
		assert.equal(h.installs, 1);
	});

	it('tapping "Update ready" applies a pending update to the visible page', async () => {
		const h = new Harness(v(10), v(11));
		await h.updater.check('launch');
		h.updater.applyNow();
		await new Promise((r) => setImmediate(r));
		assert.deepEqual(h.reloads, [null]);
		assert.equal(h.installs, 1);
	});

	it('applyNow with nothing pending does nothing', async () => {
		const h = new Harness(v(10), v(10));
		await h.updater.check('launch');
		h.updater.applyNow();
		await new Promise((r) => setImmediate(r));
		assert.deepEqual(h.reloads, []);
	});

	it('does not take over a navigation when nothing is pending', async () => {
		const h = new Harness(v(10), v(10));
		await h.updater.check('launch');
		assert.equal(h.updater.navigating('/classes'), false);
	});

	it('a visible-page navigation shows "Updating Raven" only if the install is slow', async () => {
		const h = new Harness(v(10), v(11));
		await h.updater.check('launch');
		let release!: () => void;
		h.installGate = new Promise<void>((resolve) => (release = resolve));
		h.updater.navigating('/classes');
		assert.equal(h.timers.length, 1);
		assert.equal(h.timers[0].ms, 400);
		release();
		await new Promise((r) => setImmediate(r));
		assert.equal(h.timers[0].live, false);
		assert.deepEqual(h.reloads, ['/classes']);
	});

	it('a forced update at launch shows "Updating Raven" now, installs and reloads, on any connection', async () => {
		const h = new Harness(v(10), v(14));
		h.connection = { type: 'cellular', saveData: true };
		await h.updater.check('launch');
		assert.deepEqual(h.states, ['updating']);
		assert.equal(h.installs, 1);
		assert.deepEqual(h.reloads, [null]);
		assert.equal(h.guard, v(14));
	});

	it('a forced update found later waits for hidden or a navigation', async () => {
		const h = new Harness(v(10), v(14));
		h.connection = { type: 'cellular', saveData: true };
		await h.updater.check('visible');
		assert.deepEqual(h.states, ['ready']);
		assert.deepEqual(h.reloads, []);
		h.visible = false;
		h.updater.pageHidden();
		await new Promise((r) => setImmediate(r));
		assert.deepEqual(h.reloads, [null]);
	});

	it('a 426 forces an immediate update', async () => {
		const h = new Harness(v(10), v(12));
		h.connection = cellular;
		await h.updater.check('refused');
		assert.deepEqual(h.states, ['updating']);
		assert.deepEqual(h.reloads, [null]);
	});

	it('a quiet update is skipped on cellular, and a stale "ready" is cleared', async () => {
		const h = new Harness(v(10), v(11));
		await h.updater.check('launch');
		assert.deepEqual(h.states, ['ready']);
		h.connection = cellular;
		h.clock += 3 * 60 * 1000;
		await h.updater.check('poll');
		assert.deepEqual(h.states, ['ready', 'idle']);
		assert.equal(h.updater.navigating('/classes'), false);
	});

	it('the reload guard stops a second reload towards the same version', async () => {
		const h = new Harness(v(10), v(14));
		h.guard = v(14);
		await h.updater.check('launch');
		assert.deepEqual(h.reloads, []);
		assert.equal(h.installs, 0);
	});

	it('goes back to "ready" when the page returns to the foreground while the worker installs', async () => {
		const h = new Harness(v(10), v(11));
		await h.updater.check('launch');
		let release!: () => void;
		h.installGate = new Promise<void>((resolve) => (release = resolve));
		h.visible = false;
		h.updater.pageHidden();
		h.visible = true;
		release();
		await new Promise((r) => setImmediate(r));
		assert.deepEqual(h.reloads, []);
		assert.equal(h.states.at(-1), 'ready');
	});

	it('checks on any connection, but not offline', async () => {
		const h = new Harness(v(10), v(11));
		h.connection = cellular;
		await h.updater.check('launch');
		assert.equal(h.fetches, 1);
		h.online = false;
		h.clock += 10 * 60 * 1000;
		await h.updater.check('poll');
		assert.equal(h.fetches, 1);
	});

	it('throttles polls to every 2 minutes; launch and a 426 get through sooner', async () => {
		const h = new Harness(v(10), v(10));
		await h.updater.check('launch');
		await h.updater.check('poll');
		await h.updater.check('visible');
		assert.equal(h.fetches, 1);
		h.clock += 2 * 60 * 1000;
		await h.updater.check('visible');
		assert.equal(h.fetches, 2);
		await h.updater.check('launch');
		assert.equal(h.fetches, 3);
		h.clock += 11 * 1000;
		await h.updater.check('refused');
		assert.equal(h.fetches, 4);
		h.clock += 1000;
		await h.updater.check('refused');
		assert.equal(h.fetches, 4);
	});

	it('survives an unreadable version.json', async () => {
		const h = new Harness(v(10), null);
		await h.updater.check('launch');
		assert.deepEqual(h.states, []);
		assert.deepEqual(h.reloads, []);
	});
});
