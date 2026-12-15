/**
 * Pure helpers for the Class info panel (#35). Relative `.ts` imports only (no Svelte,
 * no `$lib`) so `node --test --experimental-strip-types` can run them directly.
 */

import { safeHttpUrl } from '../classroom/helpers.ts';

const SYLLABUS_RE = /\bsyllabus\b/i;

export interface ClassInfoCategoryLike {
	name: string;
	weight: number;
	drop_scores?: number | null;
}

export interface ClassInfoDetailLike {
	teacher?: string | null;
	teacher_email?: string | null;
	room?: string | null;
	period?: string | null;
	is_weighting_on?: boolean;
	categories?: readonly ClassInfoCategoryLike[];
}

export interface ClassInfoCourseLike {
	teacher?: string | null;
	teacher_email?: string | null;
	room?: string | null;
	period?: string | null;
	google_classroom_url?: string | null;
}

export interface ClassInfoMaterialLike {
	title?: string | null;
	url?: string | null;
}

export interface ClassInfoAnnouncementLike {
	text?: string | null;
	alternate_link?: string | null;
	materials?: readonly ClassInfoMaterialLike[];
}

export interface ClassInfoInput {
	detail?: ClassInfoDetailLike | null;
	course?: ClassInfoCourseLike | null;
	materials?: readonly ClassInfoMaterialLike[];
	announcements?: readonly ClassInfoAnnouncementLike[];
}

export interface ClassInfoCategoryRow {
	name: string;
	weight: number | null;
	dropScores: number;
	label: string;
}

export interface ClassInfo {
	teacherName: string | null;
	teacherEmail: string | null;
	teacherEmailHref: string | null;
	room: string | null;
	period: string | null;
	gradingMode: 'weighted' | 'points' | null;
	gradingLabel: string | null;
	categories: ClassInfoCategoryRow[];
	classroomUrl: string | null;
	syllabusUrl: string | null;
	syllabusTitle: string | null;
	hasAnyInfo: boolean;
}

function clean(value: string | null | undefined): string | null {
	if (typeof value !== 'string') return null;
	const trimmed = value.trim();
	return trimmed.length > 0 ? trimmed : null;
}

/** Returns a safe `mailto:` href for a teacher email, or `null` if missing/invalid. */
export function safeMailtoHref(email: string | null | undefined): string | null {
	const trimmed = clean(email);
	if (!trimmed || trimmed.length > 254) return null;
	if (/[\u0000-\u001f\u007f\s?&#,;]/.test(trimmed)) return null;
	if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) return null;
	return `mailto:${encodeURIComponent(trimmed)}`;
}

function formatWeight(weight: number): string {
	return `${Number(weight.toFixed(1))}%`;
}

function formatCategoryRow(cat: ClassInfoCategoryLike, weighted: boolean): ClassInfoCategoryRow {
	const name = cat.name.trim() || 'Category';
	const dropScores =
		typeof cat.drop_scores === 'number' && Number.isFinite(cat.drop_scores) && cat.drop_scores > 0
			? Math.floor(cat.drop_scores)
			: 0;
	const weight =
		weighted && typeof cat.weight === 'number' && Number.isFinite(cat.weight) ? cat.weight : null;

	const parts: string[] = [weight !== null ? `${name} ${formatWeight(weight)}` : name];
	if (dropScores > 0) parts.push(`drops lowest ${dropScores}`);

	return {
		name,
		weight,
		dropScores,
		label: parts.join(' · ')
	};
}

function findSyllabus(
	materials?: readonly ClassInfoMaterialLike[],
	announcements?: readonly ClassInfoAnnouncementLike[]
): { url: string; title: string } | null {
	for (const m of materials ?? []) {
		const title = clean(m.title);
		if (!title || !SYLLABUS_RE.test(title)) continue;
		const url = safeHttpUrl(m.url);
		if (url) return { url, title };
	}

	for (const a of announcements ?? []) {
		for (const m of a.materials ?? []) {
			const title = clean(m.title);
			if (!title || !SYLLABUS_RE.test(title)) continue;
			const url = safeHttpUrl(m.url);
			if (url) return { url, title };
		}
		if (a.text && SYLLABUS_RE.test(a.text)) {
			const url = safeHttpUrl(a.alternate_link);
			if (url) return { url, title: 'Syllabus' };
		}
	}

	return null;
}

/**
 * Extracts only the class info fields that actually exist (never empty placeholders).
 * External URLs are sanitized through `safeHttpUrl`.
 */
export function extractClassInfo({
	detail,
	course,
	materials,
	announcements
}: ClassInfoInput): ClassInfo {
	const teacherName = clean(detail?.teacher) ?? clean(course?.teacher);
	const rawEmail = clean(detail?.teacher_email) ?? clean(course?.teacher_email);
	const teacherEmailHref = safeMailtoHref(rawEmail);
	const teacherEmail = teacherEmailHref ? rawEmail : null;
	const room = clean(detail?.room) ?? clean(course?.room);
	const period = clean(detail?.period) ?? clean(course?.period);

	let gradingMode: ClassInfo['gradingMode'] = null;
	let gradingLabel: string | null = null;
	let categories: ClassInfoCategoryRow[] = [];

	if (detail && typeof detail.is_weighting_on === 'boolean') {
		const rawCats = detail.categories ?? [];
		if (detail.is_weighting_on && rawCats.length > 0) {
			gradingMode = 'weighted';
			gradingLabel = 'Weighted categories';
			categories = rawCats.map((c) => formatCategoryRow(c, true));
		} else {
			gradingMode = 'points';
			gradingLabel = 'Total points';
			categories = rawCats
				.filter(
					(c) =>
						typeof c.drop_scores === 'number' && Number.isFinite(c.drop_scores) && c.drop_scores > 0
				)
				.map((c) => formatCategoryRow(c, false));
		}
	}

	const classroomUrl = safeHttpUrl(course?.google_classroom_url);
	const syllabus = findSyllabus(materials, announcements);

	const hasAnyInfo = Boolean(
		teacherName ||
			teacherEmailHref ||
			room ||
			period ||
			gradingLabel ||
			classroomUrl ||
			syllabus
	);

	return {
		teacherName,
		teacherEmail,
		teacherEmailHref,
		room,
		period,
		gradingMode,
		gradingLabel,
		categories,
		classroomUrl,
		syllabusUrl: syllabus?.url ?? null,
		syllabusTitle: syllabus?.title ?? null,
		hasAnyInfo
	};
}
