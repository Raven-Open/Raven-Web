import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import type { AttendanceResponse } from '../api/studentvue';
import {
	attendanceCacheKey,
	ATTENDANCE_MAX_AGE_MS,
	clearAllAttendanceCaches,
	getCachedAttendanceForTerm,
	readAttendanceCache,
	writeAttendanceCache,
	type AttendanceCacheStorages
} from './cache.ts';

function memoryStorage(failWrites = false): Storage {
	const data = new Map<string, string>();
	return {
		get length() {
			return data.size;
		},
		clear: () => data.clear(),
		getItem: (k: string) => (data.has(k) ? data.get(k)! : null),
		key: (i: number) => [...data.keys()][i] ?? null,
		removeItem: (k: string) => void data.delete(k),
		setItem: (k: string, v: string) => {
			if (failWrites) throw new Error('QuotaExceededError');
			data.set(k, String(v));
		}
	};
}

const stores = (): AttendanceCacheStorages => ({ local: memoryStorage(), session: memoryStorage() });

const response = (term: string | null, absences = 1): AttendanceResponse => ({
	terms: ['Semester 1', 'Semester 2'],
	active_term: term,
	summary: {
		absences,
		excused_absences: absences,
		unexcused_absences: 0,
		tardies: 0,
		days_present: null,
		attendance_rate: 98.5
	},
	by_class: [],
	records: []
});

describe('attendance cache', () => {
	test('persistent writes to localStorage only and reads back', () => {
		const s = stores();
		assert.equal(
			writeAttendanceCache('u1', true, response('Semester 1', 2), { storages: s, now: 1000 }),
			true
		);
		assert.ok(s.local!.getItem(attendanceCacheKey('u1')));
		assert.equal(s.session!.getItem(attendanceCacheKey('u1')), null);
		const c = readAttendanceCache('u1', true, s, 2000);
		assert.equal(c?.userId, 'u1');
		assert.equal(c?.cachedAt, 1000);
		assert.equal(c?.activeTerm, 'Semester 1');
		assert.equal(getCachedAttendanceForTerm(c, null)?.summary.absences, 2);
	});

	test('non-persistent stays strictly out of localStorage and migrates older local copy', () => {
		const s = stores();
		writeAttendanceCache('u1', true, response('Semester 1', 1), { storages: s, now: 1000 });
		const migrated = readAttendanceCache('u1', false, s, 1500);
		assert.ok(migrated);
		assert.equal(s.local!.getItem(attendanceCacheKey('u1')), null);
		assert.ok(s.session!.getItem(attendanceCacheKey('u1')));

		writeAttendanceCache('u1', false, response('Semester 1', 3), { storages: s, now: 2000 });
		assert.equal(s.local!.getItem(attendanceCacheKey('u1')), null);
		assert.equal(
			getCachedAttendanceForTerm(readAttendanceCache('u1', false, s, 2500), null)?.summary.absences,
			3
		);
	});

	test('keeps multiple terms cached and preserves default activeTerm on term switch', () => {
		const s = stores();
		writeAttendanceCache('u1', true, response('Semester 2', 1), {
			isDefaultTerm: true,
			storages: s,
			now: 1000
		});
		writeAttendanceCache('u1', true, response('Semester 1', 4), {
			isDefaultTerm: false,
			storages: s,
			now: 2000
		});
		const c = readAttendanceCache('u1', true, s, 2500);
		assert.equal(c?.activeTerm, 'Semester 2');
		assert.equal(getCachedAttendanceForTerm(c, null)?.active_term, 'Semester 2');
		assert.equal(getCachedAttendanceForTerm(c, 'Semester 1')?.summary.absences, 4);
		assert.equal(getCachedAttendanceForTerm(c, 'Missing term'), null);
	});

	test('sweeps other users on read and rejects spoofed userId blobs', () => {
		const s = stores();
		writeAttendanceCache('u1', true, response('Semester 1'), { storages: s, now: 1000 });
		// Reading as u2 wipes u1's entry.
		assert.equal(readAttendanceCache('u2', true, s, 2000), null);
		assert.equal(s.local!.getItem(attendanceCacheKey('u1')), null);

		// A u1 blob copied under u2's key is rejected and removed.
		writeAttendanceCache('u1', true, response('Semester 1'), { storages: s, now: 1000 });
		s.local!.setItem(attendanceCacheKey('u2'), s.local!.getItem(attendanceCacheKey('u1'))!);
		assert.equal(readAttendanceCache('u2', true, s, 2000), null);
		assert.equal(s.local!.getItem(attendanceCacheKey('u2')), null);
	});

	test('drops expired and corrupt entries', () => {
		const s = stores();
		writeAttendanceCache('u1', true, response('Semester 1'), { storages: s, now: 1000 });
		assert.equal(readAttendanceCache('u1', true, s, 1000 + ATTENDANCE_MAX_AGE_MS), null);
		assert.equal(s.local!.getItem(attendanceCacheKey('u1')), null);

		s.local!.setItem(attendanceCacheKey('u1'), '{bad-json');
		assert.equal(readAttendanceCache('u1', true, s, 2000), null);
		assert.equal(s.local!.getItem(attendanceCacheKey('u1')), null);
	});

	test('quota errors return false and leave no stale copy', () => {
		const s: AttendanceCacheStorages = { local: memoryStorage(true), session: memoryStorage() };
		assert.equal(writeAttendanceCache('u1', true, response('Semester 1'), { storages: s }), false);
		assert.equal(readAttendanceCache('u1', true, s), null);
		assert.equal(
			writeAttendanceCache('u1', true, response('Semester 1'), {
				storages: { local: null, session: null }
			}),
			false
		);
	});

	test('clearAllAttendanceCaches removes every user from both storages without touching other keys', () => {
		const s = stores();
		writeAttendanceCache('u1', true, response('Semester 1'), { storages: s, now: 1000 });
		writeAttendanceCache('u2', false, response('Semester 2'), { storages: s, now: 1000 });
		s.local!.setItem('unrelated-key', 'keep');
		clearAllAttendanceCaches(s);
		assert.equal(s.local!.getItem(attendanceCacheKey('u1')), null);
		assert.equal(s.session!.getItem(attendanceCacheKey('u2')), null);
		assert.equal(s.local!.getItem('unrelated-key'), 'keep');
	});

	test('the legend is cached with the response; an old copy without one still reads', () => {
		const s = stores();
		const withLegend: AttendanceResponse = {
			...response('Semester 1'),
			legend: [{ code: 'EXC', label: 'Excused' }]
		};
		writeAttendanceCache('u1', true, withLegend, { storages: s, now: 1000 });
		const back = getCachedAttendanceForTerm(readAttendanceCache('u1', true, s, 2000), 'Semester 1');
		assert.deepEqual(back?.legend, [{ code: 'EXC', label: 'Excused' }]);

		writeAttendanceCache('u2', true, response('Semester 1'), { storages: s, now: 1000 });
		const old = getCachedAttendanceForTerm(readAttendanceCache('u2', true, s, 2000), 'Semester 1');
		assert.ok(old);
		assert.equal(old.legend, undefined);
	});
});
