import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
	applyPendingRegistration,
	chosenPicks,
	classOptions,
	filterPickerOptions,
	filterPeriods,
	formatDateChip,
	groupByDate,
	isDefaultFormDirty,
	isPreregFormDirty,
	periodNotice,
	searchClasses,
	formatTimeRange,
	emailBreakSegments,
	isOversubscribed,
	isoDate,
	LOTTERY_EXPLANATION,
	lotteryDetail,
	lotterySummary,
	menuValues,
	mingaSignInMode,
	preregStatusLabel,
	preregStatusText,
	preregStatusTone,
	safeFlexImageUrl,
	upcomingFlexDates
} from './helpers.ts';

const pick = (activity_id: number, name: string) => ({ activity_id, name, teacher: null, location: null });

test('isoDate adds calendar days across months and years', () => {
	assert.equal(isoDate(new Date(2026, 11, 10, 23, 59)), '2026-12-10');
	assert.equal(isoDate(new Date(2026, 11, 10), 60), '2027-02-08');
});

test('classOptions merges by id, sorts by name and sends only pick fields', () => {
	const listed = [{ ...pick(2, 'Chess'), next_date: '2026-12-15' }, pick(1, 'Art')];
	assert.deepEqual(classOptions(listed, [pick(2, 'Chess (old name)'), pick(3, 'Band')]), [
		pick(1, 'Art'),
		pick(3, 'Band'),
		pick(2, 'Chess')
	]);
});

test('classOptions preserves image_url and fills it from later lists when missing', () => {
	const img = 'https://cdn.us.minga.io/flex/chess.jpg';
	const img2 = 'https://cdn.us.minga.io/flex/art.png';
	const merged = classOptions(
		[pick(2, 'Chess'), { ...pick(1, 'Art'), image_url: img2 }],
		[{ ...pick(2, 'Chess old'), image_url: img }]
	);
	assert.deepEqual(merged, [
		{ ...pick(1, 'Art'), image_url: img2 },
		{ ...pick(2, 'Chess'), image_url: img }
	]);
});

test('safeFlexImageUrl allows only clean https minga.io URLs', () => {
	assert.equal(safeFlexImageUrl('https://cdn.us.minga.io/a.jpg'), 'https://cdn.us.minga.io/a.jpg');
	assert.equal(safeFlexImageUrl('https://minga.io/a.png'), 'https://minga.io/a.png');
	assert.equal(safeFlexImageUrl('https://evil.example/a.png'), null);
	assert.equal(safeFlexImageUrl('https://evilminga.io/a.png'), null);
	assert.equal(safeFlexImageUrl('https://cdn.us.minga.io:8443/a.jpg'), null);
	assert.equal(safeFlexImageUrl('http://cdn.us.minga.io/a.jpg'), null);
	assert.equal(safeFlexImageUrl('javascript:alert(1)'), null);
	assert.equal(safeFlexImageUrl('data:image/png;base64,abc'), null);
	assert.equal(safeFlexImageUrl('https://user:pass@cdn.us.minga.io/a.jpg'), null);
	assert.equal(safeFlexImageUrl(null), null);
});

test('chosenPicks keeps menu order and skips empty menus', () => {
	const options = [pick(1, 'Art'), pick(2, 'Chess')];
	assert.deepEqual(chosenPicks(['2', '', '1'], options), [pick(2, 'Chess'), pick(1, 'Art')]);
	assert.deepEqual(menuValues([pick(2, 'Chess')], 3), ['2', '', '']);
});

test('isOversubscribed counts this student on top of the others', () => {
	assert.equal(isOversubscribed({ capacity: 30, others_default: 29 }), false);
	assert.equal(isOversubscribed({ capacity: 30, others_default: 30 }), true);
	assert.equal(isOversubscribed({ capacity: null, others_default: 500 }), false);
});

test('lotterySummary and lotteryDetail show exact numbers only when oversubscribed', () => {
	assert.equal(lotterySummary({ capacity: 30, others_default: 29 }), '');
	assert.equal(lotteryDetail({ capacity: 30, others_default: 29 }), '');
	assert.equal(lotterySummary({ capacity: null, others_default: 50 }), '');
	assert.equal(lotterySummary({ capacity: 30, others_default: 40 }), 'Lottery: 41 want 30 spots.');
	assert.equal(lotterySummary({ capacity: 1, others_default: 1 }), 'Lottery: 2 want 1 spot.');
	assert.equal(
		lotteryDetail({ capacity: 30, others_default: 40 }),
		`Lottery: 41 want 30 spots. ${LOTTERY_EXPLANATION}`
	);
});

test('emailBreakSegments keeps separators attached so lines wrap after @ or .', () => {
	assert.deepEqual(emailBreakSegments('student@pleasantonusd.net'), ['student@', 'pleasantonusd.', 'net']);
	assert.deepEqual(emailBreakSegments('plain'), ['plain']);
	assert.deepEqual(emailBreakSegments(''), []);
	assert.deepEqual(emailBreakSegments('a@b.'), ['a@', 'b.']);
	assert.deepEqual(emailBreakSegments('first.last@x.edu').join(''), 'first.last@x.edu');
});

test('mingaSignInMode picks one state per cause', () => {
	assert.equal(mingaSignInMode(false, false), 'connect');
	assert.equal(mingaSignInMode(false, true), 'connect');
	assert.equal(mingaSignInMode(true, true), 'inactive');
	assert.equal(mingaSignInMode(true, false), 'relogin');
});

test('preregStatusText names what happened', () => {
	const base = { date: '2026-12-15', picks: [pick(1, 'Art')], signed_up_name: 'Chess' };
	assert.equal(preregStatusText({ ...base, status: 'used_backup' }), 'Art wasn’t available. Signed up for Chess.');
	assert.equal(preregStatusText({ ...base, status: 'signed_up' }), 'Signed up for Chess');
	assert.equal(
		preregStatusText({ ...base, status: 'already_signed_up', signed_up_name: null }),
		'You were already signed up, so Raven left it.'
	);
});

test('cap_full and unavailable are distinct in label, copy, and tone', () => {
	const base = { date: '2026-12-15', picks: [pick(1, 'Art')], signed_up_name: null };

	assert.equal(preregStatusLabel('unavailable'), 'Not open');
	assert.equal(preregStatusTone('unavailable'), 'warn');
	assert.match(preregStatusText({ ...base, status: 'unavailable' }), /still trying/i);

	assert.equal(preregStatusLabel('cap_full'), 'Queue full');
	assert.equal(preregStatusTone('cap_full'), 'error');
	assert.match(preregStatusText({ ...base, status: 'cap_full' }), /not retrying/i);
	assert.match(preregStatusText({ ...base, status: 'cap_full' }), /pick another class/i);

	assert.notEqual(preregStatusLabel('cap_full'), preregStatusLabel('unavailable'));
	assert.notEqual(preregStatusText({ ...base, status: 'cap_full' }), preregStatusText({ ...base, status: 'unavailable' }));
	assert.notEqual(preregStatusTone('cap_full'), preregStatusTone('unavailable'));

	for (const status of ['waiting', 'signed_up', 'used_backup', 'already_signed_up'] as const) {
		assert.equal(preregStatusTone(status), 'neutral');
	}
});

test('formatTimeRange reads HH:MM:SS and gives nothing for junk', () => {
	assert.match(formatTimeRange('10:15:00', '10:50:00'), /10:15.*10:50/);
	assert.equal(formatTimeRange('', '10:50:00'), '');
});

const period = (period_id: number, date: string, registered: boolean) => ({
	period_id,
	title: 'FlexTime',
	date,
	start_time: '12:46:00',
	end_time: '13:41:00',
	deadline: null,
	self_signup: true,
	open: true,
	registration: registered ? { activity_id: 1, name: 'Art', location: null, locked: false } : null
});

test('periodNotice says why a period is closed, or when it closes', () => {
	const open = period(1, '2026-12-16', false);
	assert.deepEqual(periodNotice(open), { closed: false, text: '' });
	assert.match(periodNotice({ ...open, deadline: '2026-12-16T11:46:00' }).text, /^Register before .*16.*11:46/);
	assert.deepEqual(periodNotice({ ...open, open: false }), { closed: true, text: 'Past deadline' });
	assert.deepEqual(periodNotice({ ...open, open: false, self_signup: false }), {
		closed: true,
		text: 'No self sign-up'
	});
});

test('periods group by date and filter by whether the student is signed up', () => {
	const list = [period(1, '2026-12-10', true), period(2, '2026-12-16', false), period(3, '2026-12-16', true)];
	assert.deepEqual(
		groupByDate(list).map((d) => [d.date, d.periods.map((p) => p.period_id)]),
		[
			['2026-12-10', [1]],
			['2026-12-16', [2, 3]]
		]
	);
	assert.deepEqual(filterPeriods(list, 'enrolled').map((p) => p.period_id), [1, 3]);
	assert.deepEqual(filterPeriods(list, 'not-enrolled').map((p) => p.period_id), [2]);
	assert.equal(filterPeriods(list, 'all').length, 3);
});

test('searchClasses matches name, teacher or room', () => {
	const list = [{ ...pick(1, 'Art'), teacher: 'Ms. Ng' }, { ...pick(2, 'Chess'), location: 'Room 214' }];
	assert.deepEqual(searchClasses(list, ' ng ').map((c) => c.name), ['Art']);
	assert.deepEqual(searchClasses(list, '214').map((c) => c.name), ['Chess']);
	assert.equal(searchClasses(list, '').length, 2);
});

test('filterPeriodClasses hides full and restricted classes when onlyOpen is on', async () => {
	const { filterPeriodClasses } = await import('./helpers.ts');
	const list = [
		{ ...pick(1, 'Open Study'), full: false, restricted: false },
		{ ...pick(2, 'Full Lab'), full: true, restricted: false },
		{ ...pick(3, 'Restricted Band'), full: false, restricted: true },
		{ ...pick(4, 'Open Art'), full: false, restricted: false }
	];
	assert.equal(filterPeriodClasses(list, '', false).length, 4);
	assert.deepEqual(
		filterPeriodClasses(list, '', true).map((c) => c.name),
		['Open Study', 'Open Art']
	);
	assert.deepEqual(
		filterPeriodClasses(list, 'art', true).map((c) => c.name),
		['Open Art']
	);
	assert.deepEqual(filterPeriodClasses(list, 'full', true), []);
});

test('applyPendingRegistration updates only the target period without mutating the input', () => {
	const img = 'https://cdn.us.minga.io/flex/alg.jpg';
	const list = [period(1, '2026-12-17', false), period(2, '2026-12-18', false)];
	const next = applyPendingRegistration(list, 1, {
		activity_id: 99,
		name: 'Algebra II Help',
		location: 'Room 104',
		image_url: img
	});
	assert.equal(list[0].registration, null);
	assert.deepEqual(next[0].registration, {
		activity_id: 99,
		name: 'Algebra II Help',
		location: 'Room 104',
		image_url: img,
		locked: false
	});
	assert.equal(next[1].registration, null);
});

test('filterPickerOptions searches and excludes already-selected slot IDs', () => {
	const list = [
		{ ...pick(1, 'Algebra Help'), teacher: 'Mr. Lee', location: '101' },
		{ ...pick(2, 'Art Studio'), teacher: 'Ms. Ng', location: '202' },
		{ ...pick(3, 'AP Biology Lab'), teacher: 'Dr. Ortiz', location: '303' }
	];
	assert.deepEqual(
		filterPickerOptions(list, 'a', [2]).map((c) => c.activity_id),
		[1, 3]
	);
	assert.deepEqual(
		filterPickerOptions(list, 'ortiz', []).map((c) => c.name),
		['AP Biology Lab']
	);
	assert.deepEqual(
		filterPickerOptions(list, '', [1, 3]).map((c) => c.activity_id),
		[2]
	);
});

test('upcomingFlexDates returns sorted unique valid dates and skips non-self-signup days', () => {
	const periods = [
		{ date: '2026-12-15', self_signup: true, open: true }, // before today
		{ date: '2026-12-16', self_signup: true, open: false }, // today but closed
		{ date: '2026-12-17', self_signup: false, open: false }, // assembly, no self-signup
		{ date: '2026-12-22', self_signup: true, open: true },
		{ date: '2026-12-18', self_signup: true, open: true },
		{ date: '2026-12-18', self_signup: true, open: true }, // duplicate
		{ date: '2027-03-01', self_signup: true, open: true } // past latest
	];
	const activities = [
		{ next_date: '2026-12-17' }, // matches non-self-signup period day -> skipped
		{ next_date: '2026-12-24' }, // extra future date in range
		{ next_date: '2026-12-18' }, // duplicate
		{ next_date: null },
		{ next_date: '2027-03-05' } // past latest
	];
	assert.deepEqual(upcomingFlexDates(periods, activities, '2026-12-16', '2027-02-14'), [
		'2026-12-18',
		'2026-12-22',
		'2026-12-24'
	]);
	assert.match(formatDateChip('2026-12-18'), /Dec 18/);
});

test('form dirty checks detect any change in values, date, or enabled state', () => {
	assert.equal(isDefaultFormDirty({ values: ['1', '', ''], enabled: true }, { values: ['1', '', ''], enabled: true }), false);
	assert.equal(isDefaultFormDirty({ values: ['1', '', ''], enabled: true }, { values: ['2', '', ''], enabled: true }), true);
	assert.equal(isDefaultFormDirty({ values: ['1', '', ''], enabled: true }, { values: ['1', '', ''], enabled: false }), true);
	assert.equal(isDefaultFormDirty({ values: ['1', ''], enabled: true }, { values: ['1', '', ''], enabled: true }), true);

	assert.equal(
		isPreregFormDirty({ date: '2026-12-18', first: '1', backup: '' }, { date: '2026-12-18', first: '1', backup: '' }),
		false
	);
	assert.equal(
		isPreregFormDirty({ date: '', first: '', backup: '' }, { date: '2026-12-18', first: '', backup: '' }),
		true
	);
	assert.equal(
		isPreregFormDirty({ date: '2026-12-18', first: '1', backup: '' }, { date: '2026-12-18', first: '1', backup: '2' }),
		true
	);
});
