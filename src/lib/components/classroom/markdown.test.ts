import assert from 'node:assert/strict';
import test from 'node:test';
import { parseMarkdown, toggleTaskLine, type Block, type Inline } from './markdown.ts';

const t = (text: string): Inline => ({ type: 'text', text });

function para(source: string): Inline[] {
	const blocks = parseMarkdown(source);
	assert.equal(blocks.length, 1, `expected one block for ${JSON.stringify(source)}`);
	const b = blocks[0];
	assert.equal(b.type, 'paragraph');
	return (b as Extract<Block, { type: 'paragraph' }>).inlines;
}

test('empty and blank input give no blocks', () => {
	assert.deepEqual(parseMarkdown(''), []);
	assert.deepEqual(parseMarkdown('   \n\n \t\n'), []);
});

test('headings map # to 1, ## to 2 and ### to 6 to 3', () => {
	const levels = parseMarkdown('# a\n## b\n### c\n#### d\n##### e\n###### f').map((b) =>
		b.type === 'heading' ? b.level : null
	);
	assert.deepEqual(levels, [1, 2, 3, 3, 3, 3]);
});

test('heading text is inline-parsed, trims closing hashes, and needs a space', () => {
	assert.deepEqual(parseMarkdown('## **Bold** title ##'), [
		{
			type: 'heading',
			level: 2,
			inlines: [{ type: 'strong', inlines: [t('Bold')] }, t(' title')]
		}
	]);
	assert.deepEqual(parseMarkdown('#nospace'), [{ type: 'paragraph', inlines: [t('#nospace')] }]);
	assert.deepEqual(parseMarkdown('#######  seven'), [
		{ type: 'paragraph', inlines: [t('#######  seven')] }
	]);
});

test('paragraphs split on blank lines and keep single newlines as br', () => {
	assert.deepEqual(parseMarkdown('one\ntwo\n\nthree'), [
		{ type: 'paragraph', inlines: [t('one'), { type: 'br' }, t('two')] },
		{ type: 'paragraph', inlines: [t('three')] }
	]);
});

test('CRLF and CR line endings are treated as newlines', () => {
	assert.deepEqual(parseMarkdown('a\r\nb\rc'), [
		{ type: 'paragraph', inlines: [t('a'), { type: 'br' }, t('b'), { type: 'br' }, t('c')] }
	]);
});

test('unordered lists accept -, * and +', () => {
	for (const marker of ['-', '*', '+']) {
		assert.deepEqual(parseMarkdown(`${marker} a\n${marker} b`), [
			{ type: 'list', ordered: false, items: [{ inlines: [t('a')] }, { inlines: [t('b')] }] }
		]);
	}
});

test('ordered lists accept 1. and 1)', () => {
	assert.deepEqual(parseMarkdown('1. a\n2. b'), [
		{ type: 'list', ordered: true, items: [{ inlines: [t('a')] }, { inlines: [t('b')] }] }
	]);
	assert.deepEqual(parseMarkdown('1) a\n2) b'), [
		{ type: 'list', ordered: true, items: [{ inlines: [t('a')] }, { inlines: [t('b')] }] }
	]);
});

test('switching between ordered and unordered starts a new list', () => {
	const blocks = parseMarkdown('- a\n1. b');
	assert.equal(blocks.length, 2);
	assert.deepEqual(
		blocks.map((b) => (b.type === 'list' ? b.ordered : null)),
		[false, true]
	);
});

test('blank lines between items keep one list; other text ends it', () => {
	assert.equal(parseMarkdown('- a\n\n- b').length, 1);
	const blocks = parseMarkdown('- a\nplain');
	assert.deepEqual(
		blocks.map((b) => b.type),
		['list', 'paragraph']
	);
});

test('indented lines continue the previous list item', () => {
	assert.deepEqual(parseMarkdown('- one\n  more'), [
		{ type: 'list', ordered: false, items: [{ inlines: [t('one'), { type: 'br' }, t('more')] }] }
	]);
});

test('a list item interrupts a paragraph, but only "1." ordered lists do', () => {
	assert.deepEqual(
		parseMarkdown('text\n- item').map((b) => b.type),
		['paragraph', 'list']
	);
	assert.deepEqual(
		parseMarkdown('text\n1. item').map((b) => b.type),
		['paragraph', 'list']
	);
	assert.deepEqual(parseMarkdown('text\n2024. a year'), [
		{ type: 'paragraph', inlines: [t('text'), { type: 'br' }, t('2024. a year')] }
	]);
});

test('task lists set checked and the 0-based source line', () => {
	assert.deepEqual(parseMarkdown('intro\n\n- [ ] todo\n- [x] done\n* [X] DONE\n1. [ ] numbered\n- plain'), [
		{ type: 'paragraph', inlines: [t('intro')] },
		{
			type: 'list',
			ordered: false,
			items: [
				{ inlines: [t('todo')], checked: false, lineIndex: 2 },
				{ inlines: [t('done')], checked: true, lineIndex: 3 },
				{ inlines: [t('DONE')], checked: true, lineIndex: 4 }
			]
		},
		{
			type: 'list',
			ordered: true,
			items: [{ inlines: [t('numbered')], checked: false, lineIndex: 5 }]
		},
		{ type: 'list', ordered: false, items: [{ inlines: [t('plain')] }] }
	]);
});

test('brackets that are not a task stay text', () => {
	assert.deepEqual(parseMarkdown('- [x]nospace\n- [] empty\n- [ab] other'), [
		{
			type: 'list',
			ordered: false,
			items: [
				{ inlines: [t('[x]nospace')] },
				{ inlines: [t('[] empty')] },
				{ inlines: [t('[ab] other')] }
			]
		}
	]);
});

test('toggleTaskLine flips the exact line in both directions', () => {
	const src = '- [ ] a\n- [x] b\n* [X] c\n1. [ ] d';
	assert.equal(toggleTaskLine(src, 0), '- [x] a\n- [x] b\n* [X] c\n1. [ ] d');
	assert.equal(toggleTaskLine(src, 1), '- [ ] a\n- [ ] b\n* [X] c\n1. [ ] d');
	assert.equal(toggleTaskLine(src, 2), '- [ ] a\n- [x] b\n* [ ] c\n1. [ ] d');
	assert.equal(toggleTaskLine(src, 3), '- [ ] a\n- [x] b\n* [X] c\n1. [x] d');
});

test('toggleTaskLine is its own inverse and parse follows it', () => {
	const src = 'x\n- [ ] a';
	const once = toggleTaskLine(src, 1);
	assert.equal(once, 'x\n- [x] a');
	assert.equal(toggleTaskLine(once, 1), src);
	const list = parseMarkdown(once)[1];
	assert.equal(list.type === 'list' && list.items[0].checked, true);
});

test('toggleTaskLine leaves non-task lines, bad indexes, and code untouched', () => {
	const src = '- plain\n- [ ] task\n```\n- [ ] in code\n```\n> - [ ] quoted';
	assert.equal(toggleTaskLine(src, 0), src);
	assert.equal(toggleTaskLine(src, 3), src);
	assert.equal(toggleTaskLine(src, 5), src);
	assert.equal(toggleTaskLine(src, -1), src);
	assert.equal(toggleTaskLine(src, 99), src);
	assert.equal(toggleTaskLine(src, 1.5), src);
	assert.equal(toggleTaskLine(src, Number.NaN), src);
});

test('toggleTaskLine normalizes line endings to \\n', () => {
	assert.equal(toggleTaskLine('- [ ] a\r\n- [ ] b\r\n', 1), '- [ ] a\n- [x] b\n');
	assert.equal(toggleTaskLine('a\r\nb', 0), 'a\nb');
});

test('toggleTaskLine keeps indentation and text', () => {
	assert.equal(toggleTaskLine('  - [ ] keep [x] this', 0), '  - [x] keep [x] this');
});

test('blockquotes hold paragraphs, lists and nested quotes', () => {
	assert.deepEqual(parseMarkdown('> quote\n> more\n>\n> - item\n> > deep'), [
		{
			type: 'blockquote',
			blocks: [
				{ type: 'paragraph', inlines: [t('quote'), { type: 'br' }, t('more')] },
				{ type: 'list', ordered: false, items: [{ inlines: [t('item')] }] },
				{ type: 'blockquote', blocks: [{ type: 'paragraph', inlines: [t('deep')] }] }
			]
		}
	]);
});

test('task syntax inside a quote is not a task (no source line to toggle)', () => {
	const [quote] = parseMarkdown('> - [ ] a');
	assert.equal(quote.type, 'blockquote');
	const list = (quote as Extract<Block, { type: 'blockquote' }>).blocks[0];
	assert.deepEqual(list, { type: 'list', ordered: false, items: [{ inlines: [t('[ ] a')] }] });
});

test('deeply nested quotes stop recursing instead of overflowing', () => {
	const blocks = parseMarkdown(`${'>'.repeat(200)} deep`);
	let depth = 0;
	let cur: Block | undefined = blocks[0];
	while (cur && cur.type === 'blockquote') {
		depth++;
		cur = cur.blocks[0];
	}
	assert.ok(depth <= 7);
});

test('fenced code keeps markdown literal and records the language', () => {
	assert.deepEqual(parseMarkdown('```ts\n# not a heading\n**not bold** - [ ] no\n```\nafter'), [
		{ type: 'code', lang: 'ts', code: '# not a heading\n**not bold** - [ ] no' },
		{ type: 'paragraph', inlines: [t('after')] }
	]);
	assert.deepEqual(parseMarkdown('```\n\n  indented\n\n```'), [
		{ type: 'code', lang: '', code: '\n  indented\n' }
	]);
});

test('unclosed fences run to the end; odd languages are dropped', () => {
	assert.deepEqual(parseMarkdown('```py\nprint(1)\n\nmore'), [
		{ type: 'code', lang: 'py', code: 'print(1)\n\nmore' }
	]);
	assert.deepEqual(parseMarkdown('```"><script>\nx\n```'), [{ type: 'code', lang: '', code: 'x' }]);
	assert.deepEqual(parseMarkdown('````\n```\ninner\n```\n````'), [
		{ type: 'code', lang: '', code: '```\ninner\n```' }
	]);
});

test('horizontal rules', () => {
	for (const rule of ['---', '***', '___', '- - -', '*  *  *', '----------']) {
		assert.deepEqual(parseMarkdown(rule), [{ type: 'hr' }], rule);
	}
	assert.deepEqual(
		parseMarkdown('a\n\n---\n\nb').map((b) => b.type),
		['paragraph', 'hr', 'paragraph']
	);
	assert.notDeepEqual(parseMarkdown('--'), [{ type: 'hr' }]);
});

test('strong, em and del', () => {
	assert.deepEqual(para('**bold** and __bold__'), [
		{ type: 'strong', inlines: [t('bold')] },
		t(' and '),
		{ type: 'strong', inlines: [t('bold')] }
	]);
	assert.deepEqual(para('*it* and _it_'), [
		{ type: 'em', inlines: [t('it')] },
		t(' and '),
		{ type: 'em', inlines: [t('it')] }
	]);
	assert.deepEqual(para('~~gone~~'), [{ type: 'del', inlines: [t('gone')] }]);
});

test('emphasis nests', () => {
	assert.deepEqual(para('**bold *and italic* text**'), [
		{
			type: 'strong',
			inlines: [t('bold '), { type: 'em', inlines: [t('and italic')] }, t(' text')]
		}
	]);
	assert.deepEqual(para('***both***'), [
		{ type: 'strong', inlines: [{ type: 'em', inlines: [t('both')] }] }
	]);
	assert.deepEqual(para('~~**x**~~'), [
		{ type: 'del', inlines: [{ type: 'strong', inlines: [t('x')] }] }
	]);
});

test('snake_case and stray underscores stay literal', () => {
	assert.deepEqual(para('foo_bar_baz'), [t('foo_bar_baz')]);
	assert.deepEqual(para('snake_case_name and __init__ in a_b'), [
		t('snake_case_name and '),
		{ type: 'strong', inlines: [t('init')] },
		t(' in a_b')
	]);
	assert.deepEqual(para('_foo_bar_'), [{ type: 'em', inlines: [t('foo_bar')] }]);
	assert.deepEqual(para('2 * 3 * 4'), [t('2 * 3 * 4')]);
});

test('inline code is literal and may contain delimiters', () => {
	assert.deepEqual(para('use `**x** _y_` here'), [
		t('use '),
		{ type: 'code', code: '**x** _y_' },
		t(' here')
	]);
	assert.deepEqual(para('`` a`b ``'), [{ type: 'code', code: 'a`b' }]);
	assert.deepEqual(para('`<script>alert(1)</script>`'), [
		{ type: 'code', code: '<script>alert(1)</script>' }
	]);
});

test('backslash escapes', () => {
	assert.deepEqual(para('\\*not em\\* and \\_x\\_'), [t('*not em* and _x_')]);
	assert.deepEqual(para('a \\q b'), [t('a \\q b')]);
});

test('http and https links become link nodes', () => {
	assert.deepEqual(para('[docs](https://example.com/a?b=1)'), [
		{ type: 'link', label: 'docs', href: 'https://example.com/a?b=1' }
	]);
	assert.deepEqual(para('see [x](http://example.com) now'), [
		t('see '),
		{ type: 'link', label: 'x', href: 'http://example.com/' },
		t(' now')
	]);
	assert.deepEqual(para('[t](https://example.com "a title")'), [
		{ type: 'link', label: 't', href: 'https://example.com/' }
	]);
	assert.deepEqual(para('[t](<https://example.com/a>)'), [
		{ type: 'link', label: 't', href: 'https://example.com/a' }
	]);
});

test('unsafe or odd link targets render as plain text', () => {
	const bad = [
		'javascript:alert(1)',
		'JaVaScRiPt:alert(1)',
		'data:text/html,<script>alert(1)</script>',
		'vbscript:msgbox(1)',
		'file:///etc/passwd',
		'ftp://example.com',
		'//example.com',
		'/relative/path',
		'example.com',
		'http:example.com',
		'http://',
		' javascript:alert(1)'
	];
	for (const url of bad) {
		const inlines = para(`[click](${url})`);
		assert.ok(
			inlines.every((n) => n.type === 'text'),
			`${url} must not produce a link`
		);
		assert.equal(JSON.stringify(inlines).includes('"href"'), false, url);
	}
	assert.deepEqual(para('[a](javascript:alert(1))'), [t('[a](javascript:alert(1))')]);
});

test('malformed links stay literal', () => {
	assert.deepEqual(para('[label] (https://example.com)'), [t('[label] (https://example.com)')]);
	assert.deepEqual(para('[label](https://example.com'), [t('[label](https://example.com')]);
	assert.deepEqual(para('[unclosed'), [t('[unclosed')]);
});

test('raw HTML is just text', () => {
	assert.deepEqual(para('<img src=x onerror=alert(1)>'), [t('<img src=x onerror=alert(1)>')]);
	assert.deepEqual(para('**<b>x</b>**'), [{ type: 'strong', inlines: [t('<b>x</b>')] }]);
});

test('unclosed delimiters stay literal', () => {
	assert.deepEqual(para('**bold'), [t('**bold')]);
	assert.deepEqual(para('*it'), [t('*it')]);
	assert.deepEqual(para('_it'), [t('_it')]);
	assert.deepEqual(para('~~del'), [t('~~del')]);
	assert.deepEqual(para('a `code'), [t('a `code')]);
	assert.deepEqual(para('**a *b**'), [{ type: 'strong', inlines: [t('a *b')] }]);
	assert.deepEqual(para('~single~'), [t('~single~')]);
	assert.deepEqual(para('** spaced **'), [t('** spaced **')]);
});

test('inline syntax works inside list items and across a line break', () => {
	assert.deepEqual(parseMarkdown('- **a** [l](https://e.com)'), [
		{
			type: 'list',
			ordered: false,
			items: [
				{
					inlines: [
						{ type: 'strong', inlines: [t('a')] },
						t(' '),
						{ type: 'link', label: 'l', href: 'https://e.com/' }
					]
				}
			]
		}
	]);
	assert.deepEqual(para('a **b\nc** d'), [
		t('a '),
		{ type: 'strong', inlines: [t('b'), { type: 'br' }, t('c')] },
		t(' d')
	]);
});

test('pathological input finishes quickly and never throws', () => {
	const inputs = [
		'*'.repeat(5000),
		'_a '.repeat(3000),
		'['.repeat(3000),
		'`'.repeat(3001),
		'**a '.repeat(2000),
		'('.repeat(4000),
		'>'.repeat(3000)
	];
	const start = Date.now();
	for (const input of inputs) assert.ok(Array.isArray(parseMarkdown(input)));
	assert.ok(Date.now() - start < 5000);
});
