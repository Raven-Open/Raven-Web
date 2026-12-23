/** Pure helpers for the per-assignment personal scratchpad (tested with `node --test`). */

export const SCRATCH_MAX_BYTES = 16 * 1024;
/** Show the byte counter only once the student nears the limit. */
export const SCRATCH_COUNTER_THRESHOLD = 14 * 1024;

const encoder = new TextEncoder();

export function normalizeScratchText(text: string): string {
	return text.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
}

export function scratchByteLength(text: string): number {
	return encoder.encode(normalizeScratchText(text)).byteLength;
}

function hasDisallowedControl(text: string): boolean {
	for (let i = 0; i < text.length; i++) {
		const code = text.charCodeAt(i);
		if (code === 0x09 || code === 0x0a || code === 0x0d) continue;
		if (code < 0x20 || code === 0x7f) return true;
	}
	return false;
}

export function validateScratchText(text: string): string | null {
	if (hasDisallowedControl(text)) {
		return "Notes can't contain control characters.";
	}
	if (scratchByteLength(text) > SCRATCH_MAX_BYTES) {
		return 'Notes are too long (16 KB max).';
	}
	return null;
}

export function scratchDraftKey(courseId: string, workId: string): string {
	return `scratch-draft:${courseId}/${workId}`;
}

/**
 * Whether `draft` differs meaningfully from `savedBody`. Two blank/whitespace-only strings
 * both mean "empty scratchpad", so neither counts as unsaved.
 */
export function isScratchDirty(draft: string, savedBody: string): boolean {
	const a = normalizeScratchText(draft);
	const b = normalizeScratchText(savedBody);
	if (a.trim() === '' && b.trim() === '') return false;
	return a !== b;
}

export function formatScratchBytes(bytes: number): string {
	const kb = Math.round((bytes / 1024) * 10) / 10;
	return `${kb} KB / 16 KB`;
}
