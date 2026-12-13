import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
	describeLinkPreview,
	extractUrlsFromText,
	tokenizeTextWithLinks,
	youtubeVideoId
} from './linkPreview.ts';

test('extractUrlsFromText trims trailing punctuation, preserves balanced parens, and deduplicates', () => {
	const text = [
		'Read https://example.com/guide.',
		'Also check (https://en.wikipedia.org/wiki/Cell_(biology))!',
		'Duplicate: https://example.com/guide,',
		'List item [https://desmos.com/calculator];',
		'Question? https://quizlet.com/123/review?foo=bar:?'
	].join(' ');

	assert.deepEqual(extractUrlsFromText(text), [
		'https://example.com/guide',
		'https://en.wikipedia.org/wiki/Cell_(biology)',
		'https://desmos.com/calculator',
		'https://quizlet.com/123/review?foo=bar'
	]);
});

test('extractUrlsFromText rejects unsafe schemes and malformed URLs', () => {
	const text = 'javascript:alert(1) data:text/html,<script>x</script> ftp://files.example.com/a http:// https://valid.example/page';
	assert.deepEqual(extractUrlsFromText(text), ['https://valid.example/page']);
});

test('tokenizeTextWithLinks splits text into alternating safe tokens without losing characters', () => {
	const text = 'Watch (https://youtu.be/dQw4w9WgXcQ), then read https://docs.google.com/document/d/abc/edit.';
	const tokens = tokenizeTextWithLinks(text);

	assert.deepEqual(tokens, [
		{ type: 'text', value: 'Watch (' },
		{
			type: 'link',
			value: 'https://youtu.be/dQw4w9WgXcQ',
			href: 'https://youtu.be/dQw4w9WgXcQ'
		},
		{ type: 'text', value: '), then read ' },
		{
			type: 'link',
			value: 'https://docs.google.com/document/d/abc/edit',
			href: 'https://docs.google.com/document/d/abc/edit'
		},
		{ type: 'text', value: '.' }
	]);

	const reconstructed = tokens.map((t) => t.value).join('');
	assert.equal(reconstructed, text);
});

test('tokenizeTextWithLinks keeps unsafe schemes and plain text untouched', () => {
	const plain = 'No links here — just javascript:void(0) and notes.';
	assert.deepEqual(tokenizeTextWithLinks(plain), [{ type: 'text', value: plain }]);
	assert.deepEqual(tokenizeTextWithLinks(''), []);
});

test('youtubeVideoId matches watch, youtu.be, shorts, and embed URLs with strict 11-char IDs', () => {
	assert.equal(youtubeVideoId('https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=12s'), 'dQw4w9WgXcQ');
	assert.equal(youtubeVideoId('https://youtu.be/dQw4w9WgXcQ?si=abc'), 'dQw4w9WgXcQ');
	assert.equal(youtubeVideoId('https://youtube.com/shorts/AbCdEf_12-3'), 'AbCdEf_12-3');
	assert.equal(youtubeVideoId('https://www.youtube.com/embed/AbCdEf_12-3'), 'AbCdEf_12-3');
	assert.equal(youtubeVideoId('https://m.youtube.com/watch?v=AbCdEf_12-3'), 'AbCdEf_12-3');

	assert.equal(youtubeVideoId('https://www.youtube.com/watch?v=short'), null);
	assert.equal(youtubeVideoId('https://www.youtube.com/watch?v=too_long_video_id'), null);
	assert.equal(youtubeVideoId('https://notyoutube.com/watch?v=dQw4w9WgXcQ'), null);
	assert.equal(youtubeVideoId('javascript:alert(1)'), null);
});

test('describeLinkPreview classifies platforms, PDFs, and Google Workspace links', () => {
	const cases: Array<[string, string, string]> = [
		['https://docs.google.com/document/d/123/edit', 'Google Docs', 'doc'],
		['https://docs.google.com/presentation/d/123/edit', 'Google Slides', 'slides'],
		['https://docs.google.com/spreadsheets/d/123/edit', 'Google Sheets', 'sheets'],
		['https://docs.google.com/forms/d/e/123/viewform', 'Google Forms', 'form'],
		['https://forms.gle/abcdef', 'Google Forms', 'form'],
		['https://drive.google.com/file/d/123/view', 'Google Drive', 'drive'],
		['https://www.desmos.com/calculator/abc', 'Desmos', 'link'],
		['https://www.khanacademy.org/math/calculus', 'Khan Academy', 'link'],
		['https://quizlet.com/123/unit-4-flash-cards/', 'Quizlet', 'link'],
		['https://apclassroom.collegeboard.org/12/home', 'AP Classroom', 'link'],
		['https://www.collegeboard.org/', 'College Board', 'link'],
		['https://kahoot.it/', 'Kahoot', 'link'],
		['https://www.gimkit.com/join', 'Gimkit', 'link'],
		['https://edpuzzle.com/assignments/123/watch', 'Edpuzzle', 'link'],
		['https://padlet.com/teacher/board', 'Padlet', 'link'],
		['https://github.com/org/repo', 'GitHub', 'link'],
		['https://en.wikipedia.org/wiki/Mitosis', 'Wikipedia', 'link'],
		['https://school.example.org/files/Lab_Safety_Guide.pdf', 'PDF', 'pdf']
	];

	for (const [url, expectedSite, expectedKind] of cases) {
		const preview = describeLinkPreview(url);
		assert.ok(preview, `Expected preview for ${url}`);
		assert.equal(preview.siteLabel, expectedSite, `siteLabel for ${url}`);
		assert.equal(preview.kind, expectedKind, `kind for ${url}`);
	}
});

test('describeLinkPreview handles thumbnails safely and prioritizes HTTPS material thumbnail_url', () => {
	const yt = describeLinkPreview('https://youtu.be/dQw4w9WgXcQ');
	assert.ok(yt);
	assert.equal(yt.kind, 'youtube');
	assert.equal(yt.thumbnailUrl, 'https://i.ytimg.com/vi/dQw4w9WgXcQ/mqdefault.jpg');

	const ytWithMaterialThumb = describeLinkPreview('https://youtu.be/dQw4w9WgXcQ', {
		title: 'AP Bio Lecture 4',
		thumbnail_url: 'https://lh3.googleusercontent.com/thumb123'
	});
	assert.ok(ytWithMaterialThumb);
	assert.equal(ytWithMaterialThumb.title, 'AP Bio Lecture 4');
	assert.equal(ytWithMaterialThumb.thumbnailUrl, 'https://lh3.googleusercontent.com/thumb123');

	const insecureThumb = describeLinkPreview('https://youtu.be/dQw4w9WgXcQ', {
		thumbnail_url: 'http://insecure.example.com/thumb.jpg'
	});
	assert.ok(insecureThumb);
	assert.equal(insecureThumb.thumbnailUrl, 'https://i.ytimg.com/vi/dQw4w9WgXcQ/mqdefault.jpg');

	const jsThumb = describeLinkPreview('https://example.com/article', {
		thumbnail_url: 'javascript:alert(1)'
	});
	assert.ok(jsThumb);
	assert.equal(jsThumb.thumbnailUrl, null);
});

test('describeLinkPreview derives readable fallback titles and rejects unsafe URLs', () => {
	const fromPdf = describeLinkPreview('https://example.org/docs/Unit_3_Review-Notes.pdf');
	assert.ok(fromPdf);
	assert.equal(fromPdf.title, 'Unit 3 Review Notes.pdf');

	const sameAsUrl = describeLinkPreview('https://example.org/docs/Lab_Sheet.pdf', {
		title: 'https://example.org/docs/Lab_Sheet.pdf'
	});
	assert.ok(sameAsUrl);
	assert.equal(sameAsUrl.title, 'Lab Sheet.pdf');

	assert.equal(describeLinkPreview('javascript:alert(1)'), null);
	assert.equal(describeLinkPreview('not a url'), null);
});
