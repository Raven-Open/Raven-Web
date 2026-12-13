import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { code128SvgPaths, encodeCode128B } from './code128.ts';

function patternToBooleans(pattern: string): boolean[] {
	const out: boolean[] = [];
	for (let i = 0; i < pattern.length; i += 1) {
		const isBar = i % 2 === 0;
		const count = Number(pattern[i]);
		for (let j = 0; j < count; j += 1) out.push(isBar);
	}
	return out;
}

describe('encodeCode128B', () => {
	it('rejects empty strings and non-printable / non-ASCII input', () => {
		assert.equal(encodeCode128B(''), null);
		assert.equal(encodeCode128B('abc\ndef'), null);
		assert.equal(encodeCode128B('123\x00456'), null);
		assert.equal(encodeCode128B('123\x7f'), null);
		assert.equal(encodeCode128B('café'), null);
		assert.equal(code128SvgPaths(''), null);
		assert.equal(code128SvgPaths('hi\tthere'), null);
	});

	it('includes 10-module quiet zones, Start Code B, and Stop pattern with termination bar', () => {
		const result = encodeCode128B('A');
		assert.ok(result);

		// Quiet (10) + Start B (11) + 'A' (11) + checksum (11) + Stop (13) + Quiet (10) = 66
		assert.equal(result.width, 66);
		assert.equal(result.modules.length, 66);

		// Left and right quiet zones are all light (false)
		assert.deepEqual(result.modules.slice(0, 10), Array(10).fill(false));
		assert.deepEqual(result.modules.slice(result.width - 10), Array(10).fill(false));

		// Start Code B (104) pattern = '211214'
		assert.deepEqual(result.modules.slice(10, 21), patternToBooleans('211214'));

		// Stop (106) pattern = '2331112' (ends with 2-module dark termination bar)
		assert.deepEqual(result.modules.slice(result.width - 23, result.width - 10), patternToBooleans('2331112'));
	});

	it('computes exact Mod-103 checksum for known reference values', () => {
		// 'A' is ASCII 65 -> value 33
		// Checksum = (104 + 1 * 33) % 103 = 137 % 103 = 34 -> pattern '131123'
		const singleA = encodeCode128B('A');
		assert.ok(singleA);
		assert.deepEqual(singleA.modules.slice(32, 43), patternToBooleans('131123'));

		// '123456' -> values [17, 18, 19, 20, 21, 22]
		// Sum = 104 + 1*17 + 2*18 + 3*19 + 4*20 + 5*21 + 6*22 = 104 + 17 + 36 + 57 + 80 + 105 + 132 = 531
		// 531 % 103 = 16 -> pattern '123122'
		const numeric = encodeCode128B('123456');
		assert.ok(numeric);
		// Width = 10 + 11*(1 + 6 + 1) + 13 + 10 = 121
		assert.equal(numeric.width, 121);
		const checksumStart = 10 + 11 * 7; // 87
		assert.deepEqual(numeric.modules.slice(checksumStart, checksumStart + 11), patternToBooleans('123122'));

		// 'Bar' -> B=34, a=65, r=82
		// Sum = 104 + 1*34 + 2*65 + 3*82 = 104 + 34 + 130 + 246 = 514
		// 514 % 103 = 102 -> pattern '411131'
		const word = encodeCode128B('Bar');
		assert.ok(word);
		const wordChecksumStart = 10 + 11 * 4;
		assert.deepEqual(word.modules.slice(wordChecksumStart, wordChecksumStart + 11), patternToBooleans('411131'));
	});

	it('merges adjacent dark modules cleanly in code128SvgPaths', () => {
		const encoded = encodeCode128B('123456');
		const svg = code128SvgPaths('123456');
		assert.ok(encoded && svg);
		assert.equal(svg.viewBoxWidth, encoded.width);

		// Reconstruct module array from rects and verify exact match
		const rebuilt = Array(svg.viewBoxWidth).fill(false);
		for (const rect of svg.rects) {
			assert.ok(rect.width >= 1);
			for (let x = rect.x; x < rect.x + rect.width; x += 1) {
				assert.equal(rebuilt[x], false, `overlapping rect at ${x}`);
				rebuilt[x] = true;
			}
		}
		assert.deepEqual(rebuilt, encoded.modules);

		// No two rects should touch without a gap
		for (let i = 1; i < svg.rects.length; i += 1) {
			assert.ok(svg.rects[i].x > svg.rects[i - 1].x + svg.rects[i - 1].width);
		}
	});
});
