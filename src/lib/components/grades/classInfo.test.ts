import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { extractClassInfo, safeMailtoHref } from './classInfo.ts';

describe('safeMailtoHref', () => {
	test('allows valid addresses and encodes them', () => {
		assert.equal(
			safeMailtoHref('rivera@school.example'),
			'mailto:rivera%40school.example'
		);
	});

	test('rejects blank, malformed, or injection-like addresses', () => {
		assert.equal(safeMailtoHref(null), null);
		assert.equal(safeMailtoHref('   '), null);
		assert.equal(safeMailtoHref('not-an-email'), null);
		assert.equal(safeMailtoHref('a@b.com?bcc=evil@x.com'), null);
		assert.equal(safeMailtoHref('a@b.com\nX-Evil: 1'), null);
	});
});

describe('extractClassInfo', () => {
	test('formats weighted categories and drop rules', () => {
		const info = extractClassInfo({
			detail: {
				teacher: 'Ms. Rivera',
				teacher_email: 'rivera@school.example',
				room: '204',
				period: '3',
				is_weighting_on: true,
				categories: [
					{ name: 'Tests', weight: 50, drop_scores: 1 },
					{ name: 'Homework', weight: 30, drop_scores: 0 },
					{ name: 'Labs', weight: 20, drop_scores: 2 }
				]
			},
			course: {
				google_classroom_url: 'https://classroom.google.com/c/abc123'
			}
		});

		assert.equal(info.hasAnyInfo, true);
		assert.equal(info.teacherName, 'Ms. Rivera');
		assert.equal(info.teacherEmail, 'rivera@school.example');
		assert.equal(info.teacherEmailHref, 'mailto:rivera%40school.example');
		assert.equal(info.room, '204');
		assert.equal(info.period, '3');
		assert.equal(info.gradingMode, 'weighted');
		assert.equal(info.gradingLabel, 'Weighted categories');
		assert.deepEqual(
			info.categories.map((c) => c.label),
			['Tests 50% · drops lowest 1', 'Homework 30%', 'Labs 20% · drops lowest 2']
		);
		assert.equal(info.classroomUrl, 'https://classroom.google.com/c/abc123');
		assert.equal(info.syllabusUrl, null);
	});

	test('formats total points mode and keeps only drop rules if present', () => {
		const info = extractClassInfo({
			detail: {
				is_weighting_on: false,
				categories: [
					{ name: 'Quizzes', weight: 0, drop_scores: 1 },
					{ name: 'Classwork', weight: 0, drop_scores: 0 }
				]
			}
		});

		assert.equal(info.gradingMode, 'points');
		assert.equal(info.gradingLabel, 'Total points');
		assert.deepEqual(
			info.categories.map((c) => c.label),
			['Quizzes · drops lowest 1']
		);
	});

	test('extracts syllabus link from materials and sanitizes unsafe URLs', () => {
		const fromMaterial = extractClassInfo({
			materials: [
				{ title: 'Syllabus', url: 'javascript:alert(1)' },
				{ title: 'AP Bio Syllabus 2026', url: 'https://docs.google.com/document/d/123' }
			]
		});
		assert.equal(fromMaterial.syllabusUrl, 'https://docs.google.com/document/d/123');
		assert.equal(fromMaterial.syllabusTitle, 'AP Bio Syllabus 2026');

		const fromAnnouncement = extractClassInfo({
			course: { google_classroom_url: 'javascript:void(0)' },
			announcements: [
				{
					text: 'Please read the course syllabus before Friday.',
					alternate_link: 'https://classroom.google.com/c/1/p/2',
					materials: []
				}
			]
		});
		assert.equal(fromAnnouncement.classroomUrl, null);
		assert.equal(fromAnnouncement.syllabusUrl, 'https://classroom.google.com/c/1/p/2');
		assert.equal(fromAnnouncement.syllabusTitle, 'Syllabus');
	});

	test('omits missing fields and reports hasAnyInfo=false when empty', () => {
		const info = extractClassInfo({
			detail: { teacher: '  ', room: null, period: '' },
			course: { teacher: null, room: undefined, google_classroom_url: '   ' },
			materials: [],
			announcements: []
		});

		assert.equal(info.hasAnyInfo, false);
		assert.equal(info.teacherName, null);
		assert.equal(info.teacherEmail, null);
		assert.equal(info.teacherEmailHref, null);
		assert.equal(info.room, null);
		assert.equal(info.period, null);
		assert.equal(info.gradingMode, null);
		assert.equal(info.gradingLabel, null);
		assert.equal(info.classroomUrl, null);
		assert.equal(info.syllabusUrl, null);
	});
});
