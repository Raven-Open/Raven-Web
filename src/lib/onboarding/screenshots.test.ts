import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { SCREENSHOT_PATHS, screenshot } from './screenshots.ts';

const file = (url: string) => new URL(`../../../static${url}`, import.meta.url);

test('each screenshot lists its PNG’s real size and has a smaller WebP with the same shape', () => {
	for (const path of SCREENSHOT_PATHS) {
		const image = screenshot(path);
		const png = readFileSync(file(image.src));
		const webp = readFileSync(file(image.webp));
		assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [image.width, image.height], path);
		assert.ok(webp.length < png.length, `${path}.webp should be smaller than the PNG`);
		assert.equal(webp.toString('ascii', 0, 4), 'RIFF', `${path}.webp should start with RIFF`);
		assert.equal(webp.toString('ascii', 8, 12), 'WEBP', `${path}.webp should be WEBP`);
		assert.equal(webp.toString('ascii', 12, 16), 'VP8X', `${path}.webp should have a VP8X header`);
		const webpWidth = 1 + (webp[24] | (webp[25] << 8) | (webp[26] << 16));
		const webpHeight = 1 + (webp[27] | (webp[28] << 8) | (webp[29] << 16));
		const pngRatio = image.width / image.height;
		const webpRatio = webpWidth / webpHeight;
		assert.ok(
			Math.abs(webpRatio - pngRatio) <= 0.005,
			`${path}.webp aspect ratio ${webpRatio.toFixed(4)} (${webpWidth}x${webpHeight}) differs from PNG ${pngRatio.toFixed(4)} (${image.width}x${image.height})`
		);
	}
});
