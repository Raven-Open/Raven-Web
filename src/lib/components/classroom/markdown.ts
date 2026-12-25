/**
 * A small, dependency-free Markdown parser for scratchpad notes.
 *
 * It returns a structured AST and never HTML, so the UI renders nodes with ordinary Svelte
 * elements and text interpolation; nothing here can inject markup. Only `http:`/`https:`
 * links survive. Pure (no Svelte/DOM) so it runs under `node --test`.
 */
import { safeHttpUrl } from './helpers.ts';

export type Inline =
	| { type: 'text'; text: string }
	| { type: 'strong'; inlines: Inline[] }
	| { type: 'em'; inlines: Inline[] }
	| { type: 'del'; inlines: Inline[] }
	| { type: 'code'; code: string }
	| { type: 'link'; label: string; href: string }
	| { type: 'br' };

export interface ListItem {
	inlines: Inline[];
	/** Set only for task items (`- [ ]` / `- [x]`). */
	checked?: boolean;
	/** 0-based source line of a task item, for {@link toggleTaskLine}. */
	lineIndex?: number;
}

export type Block =
	| { type: 'heading'; level: 1 | 2 | 3; inlines: Inline[] }
	| { type: 'paragraph'; inlines: Inline[] }
	| { type: 'list'; ordered: boolean; items: ListItem[] }
	| { type: 'blockquote'; blocks: Block[] }
	| { type: 'code'; lang: string; code: string }
	| { type: 'hr' };

const MAX_NESTING = 6;

function normalize(source: string): string {
	return source.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
}

// ─── Block level ───────────────────────────────────────────────────────────

const FENCE_RE = /^ {0,3}(`{3,})[ \t]*([^`]*)$/;
const HR_RE = /^ {0,3}([-*_])(?:[ \t]*\1){2,}[ \t]*$/;
const HEADING_RE = /^ {0,3}(#{1,6})(?:[ \t]+(.*))?$/;
const QUOTE_RE = /^ {0,3}>/;
const LIST_RE = /^[ \t]*([-*+]|\d{1,9}[.)])[ \t]+(.*)$/;
const TASK_RE = /^\[([ xX])\](?:[ \t]+(.*))?$/;
const TASK_LINE_RE = /^([ \t]*(?:[-*+]|\d{1,9}[.)])[ \t]+\[)([ xX])(\](?:[ \t]|$))/;

function isBlank(line: string): boolean {
	return line.trim().length === 0;
}

/** Lines that start a block of their own and so end a paragraph. */
function startsBlock(line: string): boolean {
	if (FENCE_RE.test(line) || HR_RE.test(line) || HEADING_RE.test(line) || QUOTE_RE.test(line)) {
		return true;
	}
	const m = LIST_RE.exec(line);
	if (!m) return false;
	// Like CommonMark, only a list starting at 1 may interrupt a paragraph.
	return !/^\d/.test(m[1]) || /^1[.)]$/.test(m[1]);
}

function parseBlocks(lines: string[], depth: number, tasks: boolean): Block[] {
	const blocks: Block[] = [];
	let i = 0;
	while (i < lines.length) {
		const line = lines[i];
		if (isBlank(line)) {
			i++;
			continue;
		}

		const fence = FENCE_RE.exec(line);
		if (fence) {
			const ticks = fence[1].length;
			const closeRe = new RegExp(`^ {0,3}\`{${ticks},}[ \\t]*$`);
			const lang = /^[\w+#.-]{1,32}$/.test(fence[2].trim().split(/\s+/)[0] ?? '')
				? fence[2].trim().split(/\s+/)[0]
				: '';
			const body: string[] = [];
			i++;
			while (i < lines.length && !closeRe.test(lines[i])) {
				body.push(lines[i]);
				i++;
			}
			i++; // closing fence (or past the end for an unclosed one)
			blocks.push({ type: 'code', lang, code: body.join('\n') });
			continue;
		}

		if (HR_RE.test(line)) {
			blocks.push({ type: 'hr' });
			i++;
			continue;
		}

		const heading = HEADING_RE.exec(line);
		if (heading) {
			const text = (heading[2] ?? '').replace(/[ \t]+#+[ \t]*$/, '').trim();
			const level = heading[1].length >= 3 ? 3 : (heading[1].length as 1 | 2);
			blocks.push({ type: 'heading', level, inlines: parseInlines(text, 0) });
			i++;
			continue;
		}

		if (QUOTE_RE.test(line) && depth < MAX_NESTING) {
			const inner: string[] = [];
			while (i < lines.length && QUOTE_RE.test(lines[i])) {
				inner.push(lines[i].replace(/^ {0,3}> ?/, ''));
				i++;
			}
			blocks.push({ type: 'blockquote', blocks: parseBlocks(inner, depth + 1, false) });
			continue;
		}

		const listStart = LIST_RE.exec(line);
		if (listStart) {
			const ordered = /^\d/.test(listStart[1]);
			const items: ListItem[] = [];
			const texts: string[] = [];
			while (i < lines.length) {
				const m = LIST_RE.exec(lines[i]);
				if (m && /^\d/.test(m[1]) === ordered) {
					const item: ListItem = { inlines: [] };
					let text = m[2];
					const task = tasks ? TASK_RE.exec(text) : null;
					if (task) {
						item.checked = task[1] !== ' ';
						item.lineIndex = i;
						text = task[2] ?? '';
					}
					items.push(item);
					texts.push(text.trim());
					i++;
					continue;
				}
				if (m || isBlank(lines[i])) {
					// A blank line keeps the list going only when the next item continues it.
					let j = i;
					while (j < lines.length && isBlank(lines[j])) j++;
					const next = j < lines.length ? LIST_RE.exec(lines[j]) : null;
					if (isBlank(lines[i]) && next && /^\d/.test(next[1]) === ordered) {
						i = j;
						continue;
					}
					break;
				}
				// An indented line continues the current item.
				if (/^[ \t]+\S/.test(lines[i]) && !startsBlock(lines[i])) {
					texts[texts.length - 1] += `\n${lines[i].trim()}`;
					i++;
					continue;
				}
				break;
			}
			items.forEach((item, n) => {
				item.inlines = parseInlines(texts[n], 0);
			});
			blocks.push({ type: 'list', ordered, items });
			continue;
		}

		// Paragraph: runs until a blank line or the start of another block.
		const para: string[] = [line.trim()];
		i++;
		while (i < lines.length && !isBlank(lines[i]) && !startsBlock(lines[i])) {
			para.push(lines[i].trim());
			i++;
		}
		blocks.push({ type: 'paragraph', inlines: parseInlines(para.join('\n'), 0) });
	}
	return blocks;
}

export function parseMarkdown(source: string): Block[] {
	if (typeof source !== 'string' || source.length === 0) return [];
	return parseBlocks(normalize(source).split('\n'), 0, true);
}

/**
 * Flips `[ ]` ↔ `[x]` on the task-list item at the 0-based `lineIndex`. Line endings come
 * back as `\n`. Anything that isn't a task item (including task-looking lines inside code
 * fences or quotes) is returned untouched.
 */
export function toggleTaskLine(source: string, lineIndex: number): string {
	const text = normalize(source);
	const blocks = parseBlocks(text.split('\n'), 0, true);
	const isTask = blocks.some(
		(b) => b.type === 'list' && b.items.some((item) => item.lineIndex === lineIndex)
	);
	if (!isTask) return text;
	const lines = text.split('\n');
	lines[lineIndex] = lines[lineIndex].replace(
		TASK_LINE_RE,
		(_all, head: string, mark: string, tail: string) => `${head}${mark === ' ' ? 'x' : ' '}${tail}`
	);
	return lines.join('\n');
}

// ─── Inline level ──────────────────────────────────────────────────────────

const MAX_INLINE_DEPTH = 8;
const ESCAPABLE = '\\`*_{}[]()#+-.!~>|<"\'&:/';

function isAlnum(ch: string | undefined): boolean {
	return ch !== undefined && /[\p{L}\p{N}]/u.test(ch);
}

function isSpace(ch: string | undefined): boolean {
	return ch === undefined || /\s/.test(ch);
}

/** Index just past a code span starting at `i` (a backtick run), or -1 if it never closes. */
function codeSpanEnd(s: string, i: number): number {
	let n = 0;
	while (s[i + n] === '`') n++;
	let j = i + n;
	while (j < s.length) {
		if (s[j] !== '`') {
			j++;
			continue;
		}
		let m = 0;
		while (s[j + m] === '`') m++;
		if (m === n) return j + m;
		j += m;
	}
	return -1;
}

/**
 * Finds where an emphasis opened by `delim` at `start` closes. Returns the index of the
 * closing delimiter, or -1. `start` is the index just after the opening delimiter.
 */
function findClose(s: string, start: number, delim: string): number {
	const ch = delim[0];
	const len = delim.length;
	let j = start;
	while (j < s.length) {
		const c = s[j];
		if (c === '\\') {
			j += 2;
			continue;
		}
		if (c === '`') {
			const end = codeSpanEnd(s, j);
			j = end === -1 ? j + 1 : end;
			continue;
		}
		if (c !== ch) {
			j++;
			continue;
		}
		let run = 0;
		while (s[j + run] === ch) run++;
		if (len === 2 && run >= 2) {
			const at = j + run - 2;
			if (at > start && !isSpace(s[at - 1]) && (ch !== '_' || !isAlnum(s[at + 2]))) return at;
		} else if (len === 1 && run === 1) {
			if (j > start && !isSpace(s[j - 1]) && (ch !== '_' || !isAlnum(s[j + 1]))) return j;
		}
		j += run;
	}
	return -1;
}

/** Parses `[label](url)` at `i`; returns the end index and node, or null when malformed. */
function parseLink(s: string, i: number): { end: number; label: string; url: string } | null {
	let depth = 0;
	let j = i;
	for (; j < s.length; j++) {
		if (s[j] === '\\') {
			j++;
			continue;
		}
		if (s[j] === '[') depth++;
		else if (s[j] === ']' && --depth === 0) break;
	}
	if (j >= s.length || s[j + 1] !== '(') return null;
	const label = s.slice(i + 1, j);
	let k = j + 2;
	let parens = 1;
	for (; k < s.length; k++) {
		if (s[k] === '(') parens++;
		else if (s[k] === ')' && --parens === 0) break;
		else if (s[k] === '\n') return null;
	}
	if (k >= s.length) return null;
	let url = s.slice(j + 2, k).trim().split(/\s+/)[0] ?? '';
	if (url.startsWith('<') && url.endsWith('>')) url = url.slice(1, -1);
	return { end: k + 1, label, url };
}

function safeLink(url: string): string | null {
	// `new URL` alone accepts oddities like `http:example.com`; insist on `scheme://`.
	if (!/^https?:\/\//i.test(url)) return null;
	return safeHttpUrl(url);
}

function pushText(out: Inline[], text: string): void {
	if (text.length === 0) return;
	const last = out[out.length - 1];
	if (last && last.type === 'text') last.text += text;
	else out.push({ type: 'text', text });
}

function parseInlines(s: string, depth: number): Inline[] {
	const out: Inline[] = [];
	if (depth > MAX_INLINE_DEPTH) {
		pushText(out, s);
		return out;
	}
	let i = 0;
	while (i < s.length) {
		const c = s[i];

		if (c === '\n') {
			out.push({ type: 'br' });
			i++;
			continue;
		}

		if (c === '\\' && i + 1 < s.length && ESCAPABLE.includes(s[i + 1])) {
			pushText(out, s[i + 1]);
			i += 2;
			continue;
		}

		if (c === '`') {
			const end = codeSpanEnd(s, i);
			if (end === -1) {
				let n = 0;
				while (s[i + n] === '`') n++;
				pushText(out, s.slice(i, i + n));
				i += n;
				continue;
			}
			let n = 0;
			while (s[i + n] === '`') n++;
			let code = s.slice(i + n, end - n).replace(/\n/g, ' ');
			if (code.length > 2 && code.startsWith(' ') && code.endsWith(' ') && code.trim()) {
				code = code.slice(1, -1);
			}
			out.push({ type: 'code', code });
			i = end;
			continue;
		}

		if (c === '[') {
			const link = parseLink(s, i);
			if (link) {
				const href = safeLink(link.url);
				if (href) out.push({ type: 'link', label: link.label, href });
				else pushText(out, s.slice(i, link.end));
				i = link.end;
				continue;
			}
		}

		if (c === '*' || c === '_' || c === '~') {
			let run = 0;
			while (s[i + run] === c) run++;
			const before = s[i - 1];
			// `foo_bar_baz` stays literal: `_` may only open at a word boundary.
			const canOpen = c !== '_' || !isAlnum(before);
			let delim = '';
			if (c === '~') delim = run >= 2 ? '~~' : '';
			else delim = run >= 2 ? c + c : c;
			if (delim && canOpen && !isSpace(s[i + delim.length])) {
				const close = findClose(s, i + delim.length, delim);
				if (close !== -1) {
					const inner = parseInlines(s.slice(i + delim.length, close), depth + 1);
					const type = c === '~' ? 'del' : delim.length === 2 ? 'strong' : 'em';
					out.push({ type, inlines: inner });
					i = close + delim.length;
					continue;
				}
			}
			pushText(out, c.repeat(run));
			i += run;
			continue;
		}

		// Plain run up to the next character that might start something.
		let j = i + 1;
		while (j < s.length && !'\n\\`[*_~'.includes(s[j])) j++;
		pushText(out, s.slice(i, j));
		i = j;
	}
	return out;
}
