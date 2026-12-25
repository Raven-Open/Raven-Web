/**
 * Pure helpers for the per-assignment sketch canvas (tested with `node --test`).
 * Limits mirror the server's canvas contract; the server re-validates everything.
 */
import type { CanvasColor, CanvasData, CanvasStroke } from '../../api/scratch.ts';

export const CANVAS_VERSION = 1;
export const CANVAS_WIDTH = 1000;
export const CANVAS_HEIGHT = 600;
export const CANVAS_MAX_BYTES = 128 * 1024;
export const CANVAS_MAX_STROKES = 500;
export const CANVAS_MAX_POINTS_PER_STROKE = 2000;
export const CANVAS_MAX_TOTAL_POINTS = 15_000;
/** Show the stroke counter only once the sketch nears the stroke limit. */
export const CANVAS_STROKES_COUNTER_THRESHOLD = 400;
/** Show the size counter only once the sketch nears the byte limit. */
export const CANVAS_BYTES_COUNTER_THRESHOLD = 100 * 1024;
/** Points closer than this (in canvas units) to the previous one are dropped. */
export const CANVAS_MIN_POINT_DIST = 1.5;
export const CANVAS_WIDTH_PRESETS = [2, 4, 8] as const;
const CANVAS_MIN_STROKE_WIDTH = 1;
const CANVAS_MAX_STROKE_WIDTH = 24;

/**
 * Pen colors with a value for each theme. Each passes WCAG 4.5:1 against the light paper
 * (`#FFFFFF`) and the dark canvas surfaces (`#1C1B1B` … `#2B2A2A`); `canvas.test.ts` checks it.
 */
export const CANVAS_COLORS: readonly { id: CanvasColor; label: string; light: string; dark: string }[] = [
	{ id: 'ink', label: 'Ink', light: '#1C1B1B', dark: '#E6E1E1' },
	{ id: 'accent', label: 'Indigo', light: '#252B40', dark: '#B8C0DC' },
	{ id: 'muted', label: 'Gray', light: '#5F6368', dark: '#A8A6A6' },
	{ id: 'red', label: 'Red', light: '#B3261E', dark: '#F2A5A0' },
	{ id: 'blue', label: 'Blue', light: '#2563A8', dark: '#8FB4F0' },
	{ id: 'green', label: 'Green', light: '#1F7A52', dark: '#8FD1AE' }
];

const encoder = new TextEncoder();

export function emptyCanvasData(): CanvasData {
	return { v: 1, w: CANVAS_WIDTH, h: CANVAS_HEIGHT, s: [] };
}

/** sessionStorage key for the unsaved canvas draft of one assignment. */
export function scratchCanvasDraftKey(courseId: string, workId: string): string {
	return `scratch-canvas-draft:${courseId}/${workId}`;
}

/** Rounds to one decimal place (also turns `-0` into `0`). */
export function roundCanvasNum(n: number): number {
	return Math.round(n * 10) / 10 + 0;
}

function clamp(n: number, max: number): number {
	if (!Number.isFinite(n)) return 0;
	return Math.min(Math.max(n, 0), max);
}

/** Clamps a point into the canvas rectangle; non-finite values become 0. */
export function clampCanvasPoint(
	x: number,
	y: number,
	w: number = CANVAS_WIDTH,
	h: number = CANVAS_HEIGHT
): [number, number] {
	return [clamp(x, w), clamp(y, h)];
}

/**
 * Appends `(x, y)` (rounded to one decimal) to a flat point list unless it is closer than
 * `minDist` to the previous point or the stroke is already full. Returns a new array when a
 * point was added and the same array otherwise. The first point is always added.
 */
export function appendDecimatedPoint(
	points: number[],
	x: number,
	y: number,
	minDist: number = CANVAS_MIN_POINT_DIST
): number[] {
	if (points.length >= 2 * CANVAS_MAX_POINTS_PER_STROKE) return points;
	const rx = roundCanvasNum(x);
	const ry = roundCanvasNum(y);
	if (points.length >= 2) {
		const dx = rx - points[points.length - 2];
		const dy = ry - points[points.length - 1];
		if (Math.hypot(dx, dy) < minDist) return points;
	}
	return [...points, rx, ry];
}

export function totalCanvasPoints(data: CanvasData): number {
	let total = 0;
	for (const stroke of data.s) total += Math.floor(stroke.p.length / 2);
	return total;
}

/** Size of the JSON the server would receive, in UTF-8 bytes. */
/**
 * Serialize a `CanvasData` payload with integer-valued numbers formatted like Rust's
 * `serde_json` `f32` output (e.g. `1000` -> `1000.0`, adding 2 bytes) so the client cap
 * matches the server's serialized byte check near the 128 KB limit.
 */
export function canvasByteLength(data: CanvasData): number {
	const json = JSON.stringify(data);
	let extra = 0;
	// Every integer literal inside `w`, `h`, stroke `w`, or `p` gets `.0` in Rust f32 JSON.
	// (`v: 1` is a `u32`, so subtract 2 if present — simpler: inspect numbers explicitly.)
	const matches = json.match(/-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?/g);
	if (matches) {
		for (const m of matches) {
			if (!m.includes('.') && !m.includes('e') && !m.includes('E')) extra += 2;
		}
	}
	return encoder.encode(json).byteLength + Math.max(0, extra - 2);
}

/** Returns a short problem description, or `null` when the canvas is within the contract. */
export function validateCanvasData(data: CanvasData): string | null {
	if (data.v !== CANVAS_VERSION) return 'Unsupported canvas version.';
	if (data.w !== CANVAS_WIDTH || data.h !== CANVAS_HEIGHT) return 'Unexpected canvas size.';
	if (!Array.isArray(data.s)) return 'Strokes are missing.';
	if (data.s.length > CANVAS_MAX_STROKES) return 'Too many strokes.';
	const colors = new Set<string>(CANVAS_COLORS.map((c) => c.id));
	let total = 0;
	for (const stroke of data.s) {
		if (
			typeof stroke.w !== 'number' ||
			!Number.isFinite(stroke.w) ||
			stroke.w < CANVAS_MIN_STROKE_WIDTH ||
			stroke.w > CANVAS_MAX_STROKE_WIDTH
		) {
			return 'A stroke has an invalid width.';
		}
		if (!colors.has(stroke.c)) return 'A stroke has an unknown color.';
		if (!Array.isArray(stroke.p)) return 'A stroke has no points.';
		const len = stroke.p.length;
		if (len < 2 || len % 2 !== 0) return 'A stroke has an invalid point list.';
		if (len > 2 * CANVAS_MAX_POINTS_PER_STROKE) return 'A stroke has too many points.';
		for (let i = 0; i < len; i += 2) {
			const x = stroke.p[i];
			const y = stroke.p[i + 1];
			if (typeof x !== 'number' || typeof y !== 'number' || !Number.isFinite(x) || !Number.isFinite(y)) {
				return 'A stroke has an invalid point.';
			}
			if (x < 0 || x > data.w || y < 0 || y > data.h) return 'A stroke leaves the canvas.';
		}
		total += len / 2;
	}
	if (total > CANVAS_MAX_TOTAL_POINTS) return 'Too many points.';
	if (canvasByteLength(data) > CANVAS_MAX_BYTES) return 'The sketch is too large.';
	return null;
}

function isEmptyCanvas(data: CanvasData | null): boolean {
	return data === null || data.s.length === 0;
}

/** Deep equality for canvases; `null` and a canvas with no strokes count as the same. */
export function sameCanvasData(a: CanvasData | null, b: CanvasData | null): boolean {
	const aEmpty = isEmptyCanvas(a);
	const bEmpty = isEmptyCanvas(b);
	if (aEmpty || bEmpty) return aEmpty && bEmpty;
	if (a === null || b === null) return false;
	if (a.v !== b.v || a.w !== b.w || a.h !== b.h || a.s.length !== b.s.length) return false;
	for (let i = 0; i < a.s.length; i++) {
		const sa = a.s[i];
		const sb = b.s[i];
		if (sa.c !== sb.c || sa.w !== sb.w || sa.p.length !== sb.p.length) return false;
		for (let j = 0; j < sa.p.length; j++) {
			if (sa.p[j] !== sb.p[j]) return false;
		}
	}
	return true;
}

function distToSegment(px: number, py: number, ax: number, ay: number, bx: number, by: number): number {
	const dx = bx - ax;
	const dy = by - ay;
	const lenSq = dx * dx + dy * dy;
	if (lenSq === 0) return Math.hypot(px - ax, py - ay);
	const t = Math.min(1, Math.max(0, ((px - ax) * dx + (py - ay) * dy) / lenSq));
	return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

/**
 * True when `(x, y)` lies within `radius` of the stroke's line, plus half its width.
 * Single-point strokes (dots) are tested against that point.
 */
export function hitTestStroke(stroke: CanvasStroke, x: number, y: number, radius = 6): boolean {
	const p = stroke.p;
	if (p.length < 2) return false;
	const reach = radius + stroke.w / 2;
	if (p.length < 4) return Math.hypot(x - p[0], y - p[1]) <= reach;
	for (let i = 0; i + 3 < p.length; i += 2) {
		if (distToSegment(x, y, p[i], p[i + 1], p[i + 2], p[i + 3]) <= reach) return true;
	}
	return false;
}

export function resolveCanvasColor(color: CanvasColor, isDark: boolean): string {
	const entry = CANVAS_COLORS.find((c) => c.id === color) ?? CANVAS_COLORS[0];
	return isDark ? entry.dark : entry.light;
}

/** `512 B`, `1.5 KB`, `100 KB`. */
export function formatCanvasBytes(bytes: number): string {
	if (bytes < 1024) return `${Math.max(0, Math.round(bytes))} B`;
	return `${(bytes / 1024).toFixed(1).replace(/\.0$/, '')} KB`;
}
