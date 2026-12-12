import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
	districtPasswordHelpUrl,
	doneRows,
	helpBack,
	isMingaCredentialRejection,
	ONBOARDING_STEPS,
	resumePath
} from './helpers.ts';

test('there are five steps, StudentVUE first and Done last', () => {
	assert.equal(ONBOARDING_STEPS.length, 5);
	assert.equal(ONBOARDING_STEPS[0], 'StudentVUE');
	assert.equal(ONBOARDING_STEPS[4], 'Done');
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

test('unfinished onboarding resumes at the first step that is not done', () => {
	const none = { classroom: false, minga: false, notifications: false };
	assert.equal(resumePath(none), '/onboarding/classroom');
	assert.equal(resumePath({ ...none, classroom: true }), '/onboarding/minga');
	assert.equal(resumePath({ classroom: true, minga: true, notifications: false }), '/onboarding/notifications');
	assert.equal(resumePath({ classroom: true, minga: true, notifications: true }), '/onboarding/done');
});
