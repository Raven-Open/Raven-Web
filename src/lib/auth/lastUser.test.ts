import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
	LAST_USER_KEY,
	clearLastUser,
	parseLastUser,
	readLastUser,
	writeLastUser,
	type LastUserHint,
	type StorageLike
} from './lastUser.ts';

class MemoryStorage implements StorageLike {
	data = new Map<string, string>();
	getItem(key: string) {
		return this.data.get(key) ?? null;
	}
	setItem(key: string, value: string) {
		this.data.set(key, value);
	}
	removeItem(key: string) {
		this.data.delete(key);
	}
}

function stores() {
	return { local: new MemoryStorage(), session: new MemoryStorage() };
}

const hint = (over: Partial<LastUserHint> = {}): LastUserHint => ({
	userId: 'u-1',
	onboardingCompleted: true,
	persistent: true,
	updatedAt: 1_700_000_000_000,
	...over
});

test('a persistent hint lives in localStorage only', () => {
	const s = stores();
	s.session.setItem(LAST_USER_KEY, JSON.stringify(hint({ persistent: false })));
	writeLastUser(hint(), s);
	assert.equal(s.session.getItem(LAST_USER_KEY), null, 'old session copy removed');
	assert.ok(s.local.getItem(LAST_USER_KEY));
	assert.deepEqual(readLastUser(s), hint());
});

test('a non-persistent hint lives in sessionStorage only', () => {
	const s = stores();
	s.local.setItem(LAST_USER_KEY, JSON.stringify(hint()));
	writeLastUser(hint({ persistent: false }), s);
	assert.equal(s.local.getItem(LAST_USER_KEY), null, 'old local copy removed');
	assert.ok(s.session.getItem(LAST_USER_KEY));
	assert.deepEqual(readLastUser(s), hint({ persistent: false }));
});

test('sessionStorage is read before localStorage', () => {
	const s = stores();
	s.local.setItem(LAST_USER_KEY, JSON.stringify(hint({ userId: 'local' })));
	s.session.setItem(LAST_USER_KEY, JSON.stringify(hint({ userId: 'session', persistent: false })));
	assert.equal(readLastUser(s)?.userId, 'session');
});

test('nothing stored reads as no hint', () => {
	assert.equal(readLastUser(stores()), null);
});

test('clearLastUser empties both stores', () => {
	const s = stores();
	s.local.setItem(LAST_USER_KEY, JSON.stringify(hint()));
	s.session.setItem(LAST_USER_KEY, JSON.stringify(hint({ persistent: false })));
	clearLastUser(s);
	assert.equal(s.local.getItem(LAST_USER_KEY), null);
	assert.equal(s.session.getItem(LAST_USER_KEY), null);
	assert.equal(readLastUser(s), null);
});

test('malformed storage reads as no hint and is dropped', () => {
	for (const raw of [
		'not json',
		'null',
		'[]',
		'"str"',
		'{}',
		JSON.stringify({ ...hint(), userId: '' }),
		JSON.stringify({ ...hint(), userId: 7 }),
		JSON.stringify({ ...hint(), onboardingCompleted: 'yes' }),
		JSON.stringify({ ...hint(), persistent: 1 }),
		JSON.stringify({ ...hint(), updatedAt: '1' }),
		JSON.stringify({ ...hint(), updatedAt: null })
	]) {
		const s = stores();
		s.local.setItem(LAST_USER_KEY, raw);
		assert.equal(readLastUser(s), null, raw);
		assert.equal(s.local.getItem(LAST_USER_KEY), null, `dropped: ${raw}`);
	}
});

test('a malformed session entry does not hide a good local one', () => {
	const s = stores();
	s.session.setItem(LAST_USER_KEY, '{oops');
	s.local.setItem(LAST_USER_KEY, JSON.stringify(hint()));
	assert.deepEqual(readLastUser(s), hint());
});

test('extra fields (anything that could be PII) are never read back or written', () => {
	const s = stores();
	s.local.setItem(LAST_USER_KEY, JSON.stringify({ ...hint(), email: 'a@b.example', name: 'N' }));
	assert.deepEqual(readLastUser(s), hint());
	writeLastUser({ ...hint(), email: 'a@b.example' } as LastUserHint, s);
	const stored = JSON.parse(s.local.getItem(LAST_USER_KEY) as string);
	assert.deepEqual(Object.keys(stored).sort(), ['onboardingCompleted', 'persistent', 'updatedAt', 'userId']);
});

test('storage that throws or is missing never breaks reading or writing', () => {
	const broken: StorageLike = {
		getItem() {
			throw new Error('blocked');
		},
		setItem() {
			throw new Error('full');
		},
		removeItem() {
			throw new Error('blocked');
		}
	};
	assert.equal(readLastUser({ local: broken, session: broken }), null);
	assert.doesNotThrow(() => writeLastUser(hint(), { local: broken, session: broken }));
	assert.doesNotThrow(() => clearLastUser({ local: broken, session: broken }));
	assert.equal(readLastUser({ local: null, session: null }), null);
	assert.doesNotThrow(() => writeLastUser(hint(), { local: null, session: null }));
});

test('parseLastUser accepts exactly the contract shape', () => {
	assert.deepEqual(parseLastUser(JSON.stringify(hint())), hint());
	assert.equal(parseLastUser(null), null);
});
