import assert from 'node:assert/strict';
import test from 'node:test';
import type { CanvasData, CanvasStroke } from '../../api/scratch.ts';
import {
	CANVAS_BYTES_COUNTER_THRESHOLD,
	CANVAS_COLORS,
	CANVAS_HEIGHT,
	CANVAS_MAX_BYTES,
	CANVAS_MAX_POINTS_PER_STROKE,
	CANVAS_MAX_STROKES,
	CANVAS_MAX_TOTAL_POINTS,
	CANVAS_MIN_POINT_DIST,
	CANVAS_STROKES_COUNTER_THRESHOLD,
	CANVAS_WIDTH,
	CANVAS_WIDTH_PRESETS,
	appendDecimatedPoint,
	canvasByteLength,
	clampCanvasPoint,
	emptyCanvasData,
	formatCanvasBytes,
	hitTestStroke,
	resolveCanvasColor,
	roundCanvasNum,
	sameCanvasData,
	scratchCanvasDraftKey,
	totalCanvasPoints,
	validateCanvasData
} from './canvas.ts';

function stroke(p: number[], c: CanvasStroke['c'] = 'ink', w = 4): CanvasStroke {
	return { c, w, p };
}
function canvas(...s: CanvasStroke[]): CanvasData {
	return { ...emptyCanvasData(), s };
}

test('constants mirror the server contract', () => {
	assert.equal(CANVAS_WIDTH, 1000);
	assert.equal(CANVAS_HEIGHT, 600);
	assert.equal(CANVAS_MAX_BYTES, 131072);
	assert.equal(CANVAS_MAX_STROKES, 500);
	assert.equal(CANVAS_MAX_POINTS_PER_STROKE, 2000);
	assert.equal(CANVAS_MAX_TOTAL_POINTS, 15000);
	assert.equal(CANVAS_STROKES_COUNTER_THRESHOLD, 400);
	assert.equal(CANVAS_BYTES_COUNTER_THRESHOLD, 102400);
	assert.equal(CANVAS_MIN_POINT_DIST, 1.5);
	assert.deepEqual([...CANVAS_WIDTH_PRESETS], [2, 4, 8]);
});

test('emptyCanvasData and draft key', () => {
	assert.deepEqual(emptyCanvasData(), { v: 1, w: 1000, h: 600, s: [] });
	assert.notEqual(emptyCanvasData(), emptyCanvasData());
	assert.equal(scratchCanvasDraftKey('c1', 'w2'), 'scratch-canvas-draft:c1/w2');
});

test('roundCanvasNum rounds to one decimal', () => {
	assert.equal(roundCanvasNum(1.26), 1.3);
	assert.equal(roundCanvasNum(1.24), 1.2);
	assert.equal(roundCanvasNum(10), 10);
	assert.ok(Object.is(roundCanvasNum(-0.01), 0));
});

test('clampCanvasPoint clamps and sanitizes', () => {
	assert.deepEqual(clampCanvasPoint(-5, 700), [0, 600]);
	assert.deepEqual(clampCanvasPoint(1200, 300.5), [1000, 300.5]);
	assert.deepEqual(clampCanvasPoint(Number.NaN, Infinity), [0, 0]);
	assert.deepEqual(clampCanvasPoint(50, 50, 40, 40), [40, 40]);
});

test('appendDecimatedPoint always adds the first point and rounds', () => {
	assert.deepEqual(appendDecimatedPoint([], 10.04, 20.06), [10, 20.1]);
});

test('appendDecimatedPoint skips near points and keeps far ones', () => {
	const first = appendDecimatedPoint([], 10, 10);
	const same = appendDecimatedPoint(first, 10.5, 10.5);
	assert.equal(same, first);
	const next = appendDecimatedPoint(first, 13, 10);
	assert.deepEqual(next, [10, 10, 13, 10]);
	assert.deepEqual(first, [10, 10], 'input is not mutated');
	assert.deepEqual(appendDecimatedPoint(first, 10, 11, 0.5), [10, 10, 10, 11]);
});

test('appendDecimatedPoint enforces the per-stroke limit', () => {
	const full: number[] = [];
	for (let i = 0; i < CANVAS_MAX_POINTS_PER_STROKE; i++) full.push(i % 1000, 0);
	assert.equal(appendDecimatedPoint(full, 500, 500), full);
});

test('totalCanvasPoints and canvasByteLength', () => {
	const data = canvas(stroke([1, 1, 2, 2, 3, 3]), stroke([5, 5]));
	assert.equal(totalCanvasPoints(data), 4);
	assert.equal(totalCanvasPoints(emptyCanvasData()), 0);
	// Accounts for Rust serde_json printing integer-valued f32s with `.0` (w: 1000.0, h: 600.0).
	assert.equal(canvasByteLength(emptyCanvasData()), '{"v":1,"w":1000.0,"h":600.0,"s":[]}'.length);
});

test('validateCanvasData accepts good data', () => {
	assert.equal(validateCanvasData(emptyCanvasData()), null);
	assert.equal(validateCanvasData(canvas(stroke([0, 0, 1000, 600]), stroke([5, 5], 'red', 24))), null);
});

test('validateCanvasData rejects bad shape', () => {
	assert.ok(validateCanvasData({ ...emptyCanvasData(), v: 2 as unknown as 1 }));
	assert.ok(validateCanvasData({ ...emptyCanvasData(), w: 500 }));
	assert.ok(validateCanvasData({ ...emptyCanvasData(), h: 100 }));
	assert.ok(validateCanvasData(canvas(stroke([1, 1], 'ink', 0))));
	assert.ok(validateCanvasData(canvas(stroke([1, 1], 'ink', 25))));
	assert.ok(validateCanvasData(canvas(stroke([1, 1], 'ink', Number.NaN))));
	assert.ok(validateCanvasData(canvas(stroke([1, 1], 'pink' as unknown as 'ink'))));
	assert.ok(validateCanvasData(canvas(stroke([]))));
	assert.ok(validateCanvasData(canvas(stroke([1, 2, 3]))));
});

test('validateCanvasData rejects bad coordinates', () => {
	assert.ok(validateCanvasData(canvas(stroke([1, Number.NaN]))));
	assert.ok(validateCanvasData(canvas(stroke([1, Infinity]))));
	assert.ok(validateCanvasData(canvas(stroke([-0.1, 5]))));
	assert.ok(validateCanvasData(canvas(stroke([1000.1, 5]))));
	assert.ok(validateCanvasData(canvas(stroke([5, 601]))));
});

test('validateCanvasData enforces counts and size', () => {
	const many = Array.from({ length: CANVAS_MAX_STROKES + 1 }, () => stroke([1, 1]));
	assert.ok(validateCanvasData(canvas(...many)));
	assert.equal(validateCanvasData(canvas(...many.slice(0, CANVAS_MAX_STROKES))), null);

	const longStroke = Array.from({ length: 2 * (CANVAS_MAX_POINTS_PER_STROKE + 1) }, () => 1);
	assert.ok(validateCanvasData(canvas(stroke(longStroke))));

	const bigStroke = Array.from({ length: 2 * CANVAS_MAX_POINTS_PER_STROKE }, () => 1);
	const tooManyPoints = Array.from({ length: 8 }, () => stroke(bigStroke));
	assert.ok(totalCanvasPoints(canvas(...tooManyPoints)) > CANVAS_MAX_TOTAL_POINTS);
	assert.match(validateCanvasData(canvas(...tooManyPoints)) ?? '', /points/i);

	// Under the point limits but over the byte limit: long decimals inflate the JSON.
	const wide = Array.from({ length: 2 * CANVAS_MAX_POINTS_PER_STROKE }, (_, i) => 100.123456789 + (i % 7));
	const heavy = Array.from({ length: 7 }, () => stroke(wide));
	const data = canvas(...heavy);
	assert.ok(totalCanvasPoints(data) <= CANVAS_MAX_TOTAL_POINTS);
	assert.ok(canvasByteLength(data) > CANVAS_MAX_BYTES);
	assert.match(validateCanvasData(data) ?? '', /large/i);
});

test('sameCanvasData treats null and empty as equal', () => {
	assert.ok(sameCanvasData(null, null));
	assert.ok(sameCanvasData(null, emptyCanvasData()));
	assert.ok(sameCanvasData(emptyCanvasData(), null));
	assert.ok(!sameCanvasData(null, canvas(stroke([1, 1]))));
	assert.ok(!sameCanvasData(canvas(stroke([1, 1])), emptyCanvasData()));
});

test('sameCanvasData compares deeply', () => {
	const a = canvas(stroke([1, 1, 2, 2]));
	assert.ok(sameCanvasData(a, canvas(stroke([1, 1, 2, 2]))));
	assert.ok(!sameCanvasData(a, canvas(stroke([1, 1, 2, 3]))));
	assert.ok(!sameCanvasData(a, canvas(stroke([1, 1, 2, 2], 'red'))));
	assert.ok(!sameCanvasData(a, canvas(stroke([1, 1, 2, 2], 'ink', 8))));
	assert.ok(!sameCanvasData(a, canvas(stroke([1, 1, 2, 2]), stroke([3, 3]))));
	assert.ok(!sameCanvasData(a, canvas(stroke([1, 1]))));
});

test('hitTestStroke handles dots', () => {
	const dot = stroke([100, 100], 'ink', 4);
	assert.ok(hitTestStroke(dot, 100, 100));
	assert.ok(hitTestStroke(dot, 107, 100), 'within radius 6 + half width 2');
	assert.ok(!hitTestStroke(dot, 109, 100));
	assert.ok(hitTestStroke(dot, 120, 100, 20));
});

test('hitTestStroke handles segments', () => {
	const line = stroke([0, 0, 100, 0, 100, 100], 'ink', 2);
	assert.ok(hitTestStroke(line, 50, 4));
	assert.ok(hitTestStroke(line, 104, 50));
	assert.ok(!hitTestStroke(line, 50, 20));
	assert.ok(!hitTestStroke(line, 50, 50), 'inside the corner but far from both segments');
	assert.ok(hitTestStroke(line, -5, 0), 'near the endpoint');
	assert.ok(!hitTestStroke(line, -20, 0));
	assert.ok(!hitTestStroke(stroke([]), 0, 0));
});

test('hitTestStroke handles zero-length segments', () => {
	const stationary = stroke([10, 10, 10, 10], 'ink', 2);
	assert.ok(hitTestStroke(stationary, 12, 10));
	assert.ok(!hitTestStroke(stationary, 30, 10));
});

test('resolveCanvasColor picks per theme', () => {
	assert.equal(resolveCanvasColor('ink', false), CANVAS_COLORS[0].light);
	assert.equal(resolveCanvasColor('ink', true), CANVAS_COLORS[0].dark);
	assert.equal(resolveCanvasColor('accent', false), '#252B40');
	assert.equal(resolveCanvasColor('accent', true), '#B8C0DC');
	assert.equal(resolveCanvasColor('nope' as unknown as 'ink', false), CANVAS_COLORS[0].light);
});

function luminance(hex: string): number {
	const [r, g, b] = [1, 3, 5].map((i) => {
		const v = parseInt(hex.slice(i, i + 2), 16) / 255;
		return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
	});
	return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
function contrast(a: string, b: string): number {
	const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
	return (hi + 0.05) / (lo + 0.05);
}

test('palette has unique ids and passes 4.5:1 on paper and dark surfaces', () => {
	const ids = CANVAS_COLORS.map((c) => c.id);
	assert.equal(new Set(ids).size, ids.length);
	assert.deepEqual([...ids].sort(), ['accent', 'blue', 'green', 'ink', 'muted', 'red']);
	for (const c of CANVAS_COLORS) {
		assert.ok(contrast(c.light, '#FFFFFF') >= 4.5, `${c.id} light`);
		for (const surface of ['#1C1B1B', '#201F1F', '#2B2A2A']) {
			assert.ok(contrast(c.dark, surface) >= 4.5, `${c.id} dark on ${surface}`);
		}
	}
});

test('formatCanvasBytes', () => {
	assert.equal(formatCanvasBytes(0), '0 B');
	assert.equal(formatCanvasBytes(512), '512 B');
	assert.equal(formatCanvasBytes(1536), '1.5 KB');
	assert.equal(formatCanvasBytes(100 * 1024), '100 KB');
	assert.equal(formatCanvasBytes(CANVAS_MAX_BYTES), '128 KB');
});
