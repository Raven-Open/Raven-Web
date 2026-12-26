import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { gradeRingForCourse, type GradeRingTone } from './gradeRing.ts';

const tone = (percent: number, mark: string | null) => gradeRingForCourse({ percent, mark })?.tone;

describe('gradeRingForCourse', () => {
	const byMark: [GradeRingTone, string[]][] = [
		['green', ['A+', 'A', 'A-']],
		['orange', ['B+', 'B', 'B-']],
		['red', ['C+', 'C', 'C-', 'D+', 'D', 'D-', 'F', 'E', 'U']]
	];
	for (const [expected, marks] of byMark) {
		it(`colors ${marks.join(', ')} ${expected}`, () => {
			for (const mark of marks) assert.equal(tone(85, mark), expected, mark);
		});
	}

	it('follows the StudentVUE mark over the percent when they disagree', () => {
		assert.equal(tone(89.5, 'A-'), 'green');
		assert.equal(tone(91, 'B+'), 'orange');
		assert.equal(tone(95, 'C'), 'red');
	});

	it('ignores case and surrounding space in the mark', () => {
		assert.equal(tone(50, ' a- '), 'green');
		assert.equal(tone(50, 'b'), 'orange');
	});

	it('falls back to the percent when the mark is absent, blank or unrecognized', () => {
		for (const mark of [null, '', '  ', 'P', 'N/A', '4', 'Credit', 'Exceeds']) {
			assert.equal(tone(90, mark), 'green', `90 ${mark}`);
			assert.equal(tone(89.9, mark), 'orange', `89.9 ${mark}`);
			assert.equal(tone(80, mark), 'orange', `80 ${mark}`);
			assert.equal(tone(79.9, mark), 'red', `79.9 ${mark}`);
		}
	});

	it('fills the ring by percent', () => {
		assert.deepEqual(gradeRingForCourse({ percent: 75, mark: 'C' }), { fraction: 0.75, tone: 'red' });
	});

	it('clamps extra credit to a full ring', () => {
		assert.deepEqual(gradeRingForCourse({ percent: 100, mark: 'A+' }), { fraction: 1, tone: 'green' });
		assert.deepEqual(gradeRingForCourse({ percent: 104.2, mark: 'A+' }), { fraction: 1, tone: 'green' });
	});

	it('clamps zero and negative percents to an empty ring', () => {
		assert.deepEqual(gradeRingForCourse({ percent: 0, mark: 'F' }), { fraction: 0, tone: 'red' });
		assert.deepEqual(gradeRingForCourse({ percent: -5, mark: null }), { fraction: 0, tone: 'red' });
	});

	it('draws no ring without a real percent', () => {
		assert.equal(gradeRingForCourse({ percent: null, mark: 'A' }), null);
		assert.equal(gradeRingForCourse({ percent: null, mark: null }), null);
		assert.equal(gradeRingForCourse({ percent: NaN, mark: 'A' }), null);
		assert.equal(gradeRingForCourse({ percent: Infinity, mark: 'A' }), null);
	});
});
