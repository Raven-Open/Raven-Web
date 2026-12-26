/** The colored progress ring or bar on a classic Classes card (`classes_grade_progress`). Pure: no Svelte or `$lib` imports. */

export type GradeRingTone = 'green' | 'orange' | 'red';

export interface GradeRingSpec {
	/** How much of the ring or bar is filled, 0 to 1. */
	fraction: number;
	tone: GradeRingTone;
}

const LETTER_GRADE_RE = /^([ABCDF])[+-]?$|^([EU])$/;

/** StudentVUE's own letter grade decides the color; its percent decides when the mark isn't a letter grade. */
function toneFor(percent: number, mark: string | null): GradeRingTone {
	const m = mark?.trim().toUpperCase().match(LETTER_GRADE_RE);
	const letter = m?.[1] ?? m?.[2] ?? '';
	if (letter === 'A') return 'green';
	if (letter === 'B') return 'orange';
	if (letter !== '') return 'red';
	if (percent >= 90) return 'green';
	if (percent >= 80) return 'orange';
	return 'red';
}

/** Null when StudentVUE gave no percent: progress is never drawn from a made-up number. */
export function gradeRingForCourse(official: {
	percent: number | null;
	mark: string | null;
}): GradeRingSpec | null {
	const { percent, mark } = official;
	if (typeof percent !== 'number' || !Number.isFinite(percent)) return null;
	return {
		fraction: Math.max(0, Math.min(1, percent / 100)),
		tone: toneFor(percent, mark)
	};
}
