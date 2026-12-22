import assert from 'node:assert/strict';
import { readFileSync, statSync } from 'node:fs';
import { test } from 'node:test';
import { SCREENSHOT_PATHS, screenshot } from './screenshots.ts';

const file = (url: string) => new URL(`../../../static${url}`, import.meta.url);

test('each screenshot lists its PNG’s real size and has a smaller WebP', () => {
	for (const path of SCREENSHOT_PATHS) {
		const image = screenshot(path);
		const png = readFileSync(file(image.src));
		assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [image.width, image.height], path);
		assert.ok(statSync(file(image.webp)).size < png.length, `${path}.webp should be smaller than the PNG`);
	}
});
