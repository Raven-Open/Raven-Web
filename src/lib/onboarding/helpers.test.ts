import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
	districtPasswordHelpUrl,
	describedBy,
	helpBack,
	privacyHeaderLink,
	retiredRouteTarget,
	signupStageLabel,
	strengthAnnouncement,
	bankedSteps,
	defaultDistrictId,
	districtLabel,
	gradesWithinBudget,
	resumePath,
	signupToGradesMs,
	singleDistrict
} from './helpers.ts';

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
	assert.equal(helpBack('minga', null).href, '/flextime');
	assert.equal(helpBack('minga', 'settings').href, '/settings');
	assert.equal(helpBack('minga', 'flextime').href, '/flextime');
	assert.equal(helpBack('minga', '//evil.example').href, '/flextime');
});

test('removed pages send old bookmarks to what replaced them', () => {
	assert.equal(retiredRouteTarget('/onboarding/classroom'), '/settings/classroom');
	assert.equal(retiredRouteTarget('/onboarding/minga/'), '/flextime');
	assert.equal(retiredRouteTarget('/onboarding/notifications'), '/settings');
	assert.equal(retiredRouteTarget('/onboarding/done'), '/classes');
	assert.equal(retiredRouteTarget('/onboarding/anything-else'), '/classes');
	assert.equal(retiredRouteTarget('/verify-email'), '/');
});

test('privacy offers Log in only without a session', () => {
	assert.deepEqual(privacyHeaderLink(false), { href: '/login', label: 'Log in' });
	assert.deepEqual(privacyHeaderLink(true), { href: '/', label: 'Back to Raven' });
});

test('a signup submit is announced in two stages', () => {
	assert.equal(signupStageLabel('idle'), 'Create account');
	assert.equal(signupStageLabel('checking'), 'Checking StudentVUE…');
	assert.equal(signupStageLabel('creating'), 'Creating account…');
});

test('password strength is announced with its name, and not at all when empty', () => {
	assert.equal(strengthAnnouncement('Weak'), 'Password strength: Weak');
	assert.equal(strengthAnnouncement(''), '');
});

test('aria-describedby lists only the ids on screen', () => {
	assert.equal(describedBy(false, 'hint', 'strength'), 'hint strength');
	assert.equal(describedBy(null, undefined, false), undefined);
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

test('the Classroom rail starts ahead with Account, and StudentVUE once connected', () => {
	assert.deepEqual(bankedSteps({ studentvueConnected: true }), ['Account', 'StudentVUE']);
	assert.deepEqual(bankedSteps({ studentvueConnected: false }), ['Account']);
});
