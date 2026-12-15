import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
	districtPasswordHelpUrl,
	doneRows,
	helpBack,
	isMingaCredentialRejection,
	ONBOARDING_STEPS,
	bankedSteps,
	defaultDistrictId,
	districtLabel,
	gradesWithinBudget,
	resumePath,
	signupToGradesMs,
	singleDistrict,
	stepperItems
} from './helpers.ts';

test('there are five steps, Account first and Notifications last', () => {
	assert.equal(ONBOARDING_STEPS.length, 5);
	assert.equal(ONBOARDING_STEPS[0], 'Account');
	assert.equal(ONBOARDING_STEPS[4], 'Notifications');
});

test('a pasted district link becomes its password help page', () => {
	assert.equal(
		districtPasswordHelpUrl('https://ca-pleas-psv.edupoint.com/Home_PXP2.aspx?x=1#top'),
		'https://ca-pleas-psv.edupoint.com/PXP2_Password_Help.aspx'
	);
	assert.equal(
		districtPasswordHelpUrl('  example-psv.edupoint.com/PXP2_Login_Student.aspx '),
		'https://example-psv.edupoint.com/PXP2_Password_Help.aspx'
	);
});

test('anything that is not a web link gives no address', () => {
	assert.equal(districtPasswordHelpUrl(''), null);
	assert.equal(districtPasswordHelpUrl('javascript:alert(1)'), null);
	assert.equal(districtPasswordHelpUrl('not a link'), null);
	assert.equal(districtPasswordHelpUrl('https://user:pw@host.example/'), null);
});

test('help pages only go back to known places', () => {
	assert.equal(helpBack('studentvue', null).href, '/signup');
	assert.equal(helpBack('studentvue', 'settings').href, '/settings');
	assert.equal(helpBack('studentvue', 'https://evil.example').href, '/signup');
	assert.equal(helpBack('minga', null).href, '/onboarding/minga');
	assert.equal(helpBack('minga', 'flextime').href, '/flextime');
	assert.equal(helpBack('minga', '//evil.example').href, '/onboarding/minga');
});

test('each cross says where to finish the step', () => {
	const rows = doneRows({ studentvue: true, classroom: false, minga: false, notifications: false });
	assert.deepEqual(rows.map((r) => r.ok), [true, false, false, false]);
	assert.match(rows[1].text, /computer.*Settings/);
	assert.match(rows[2].text, /FlexTime page/);
	assert.match(rows[3].text, /Settings/);
});

test('Minga credential rejections are told apart from outages', () => {
	assert.equal(isMingaCredentialRejection(401), true);
	assert.equal(isMingaCredentialRejection(502), false);
});

test('a connected StudentVUE resumes straight to grades; otherwise StudentVUE', () => {
	assert.equal(resumePath({ studentvue: true }), '/classes');
	assert.equal(resumePath({ studentvue: false }), '/onboarding/studentvue');
});

test('one district is prefilled as a read-only label', () => {
	const one = [{ id: 'a', name: 'Pleasanton Unified' }];
	assert.equal(singleDistrict(one)?.id, 'a');
	assert.equal(districtLabel(one[0]), 'District: Pleasanton Unified');
	assert.equal(defaultDistrictId(one), 'a');
	const many = [{ id: 'x', name: 'Other' }, { id: 'p', name: 'Pleasanton Unified' }];
	assert.equal(singleDistrict(many), null);
	assert.equal(defaultDistrictId(many), 'p');
	assert.equal(defaultDistrictId([]), '');
});

test('signup to first grades is timed, and bad clocks give null', () => {
	assert.equal(signupToGradesMs(1000, 4500), 3500);
	assert.equal(signupToGradesMs(null, 4500), null);
	assert.equal(signupToGradesMs(5000, 4500), null);
	assert.equal(gradesWithinBudget(59_000), true);
	assert.equal(gradesWithinBudget(61_000), false);
	assert.equal(gradesWithinBudget(null), false);
});

test('the stepper starts ahead with Account and StudentVUE ticked', () => {
	const items = stepperItems('classroom');
	assert.deepEqual(items.map((i) => i.status), ['done', 'done', 'current', 'todo', 'todo']);
	assert.equal(stepperItems('studentvue', { studentvueConnected: true })[1].status, 'done');
	assert.equal(stepperItems('studentvue')[1].status, 'current');
	assert.deepEqual(bankedSteps({ studentvueConnected: true }), ['Account', 'StudentVUE']);
	assert.deepEqual(bankedSteps({ studentvueConnected: false }), ['Account']);
});
