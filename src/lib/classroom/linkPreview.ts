/**
 * Pure client-side link extraction, safe tokenization, and preview classification for
 * Google Classroom announcements and materials.
 *
 * Zero `$lib` or Svelte imports so `node --test --experimental-strip-types` can run it directly.
 */

export type LinkPreviewKind =
	| 'youtube'
	| 'doc'
	| 'slides'
	| 'sheets'
	| 'form'
	| 'drive'
	| 'pdf'
	| 'link';

export type TextLinkToken =
	| { type: 'text'; value: string }
	| { type: 'link'; value: string; href: string };

export interface LinkPreviewMaterial {
	title?: string;
	material_type?: string;
	thumbnail_url?: string | null;
}

export interface LinkPreview {
	href: string;
	hostname: string;
	title: string;
	siteLabel: string;
	kind: LinkPreviewKind;
	thumbnailUrl: string | null;
}

const URL_CANDIDATE_RE = /https?:\/\/[^\s<>"']+/gi;
const YOUTUBE_ID_RE = /^[A-Za-z0-9_-]{11}$/;
const SIMPLE_TRAILING_PUNCT = new Set(['.', ',', ';', ':', '!', '?']);

function safeUrl(value: string | null | undefined, httpsOnly = false): string | null {
	if (typeof value !== 'string') return null;
	const trimmed = value.trim();
	if (trimmed.length === 0 || trimmed.length > 2048) return null;
	if (/[\u0000-\u001f\u007f\s]/.test(trimmed)) return null;
	let parsed: URL;
	try {
		parsed = new URL(trimmed);
	} catch {
		return null;
	}
	if (httpsOnly) {
		if (parsed.protocol !== 'https:') return null;
	} else if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
		return null;
	}
	if (!parsed.hostname) return null;
	return parsed.href;
}

function countChar(str: string, ch: string): number {
	let n = 0;
	for (let i = 0; i < str.length; i++) {
		if (str[i] === ch) n++;
	}
	return n;
}

/**
 * Strips trailing sentence punctuation from a matched URL candidate while preserving
 * balanced closing parentheses/brackets (e.g. Wikipedia links).
 */
function trimTrailingPunctuation(raw: string): string {
	let end = raw.length;
	while (end > 0) {
		const ch = raw[end - 1];
		if (SIMPLE_TRAILING_PUNCT.has(ch)) {
			end--;
			continue;
		}
		if (ch === ')') {
			const slice = raw.slice(0, end);
			if (countChar(slice, ')') > countChar(slice, '(')) {
				end--;
				continue;
			}
		}
		if (ch === ']') {
			const slice = raw.slice(0, end);
			if (countChar(slice, ']') > countChar(slice, '[')) {
				end--;
				continue;
			}
		}
		break;
	}
	return raw.slice(0, end);
}

/**
 * Extracts unique, validated `http:`/`https:` URLs from plain announcement text in order of
 * appearance, cleanly trimming trailing sentence punctuation.
 */
export function extractUrlsFromText(text: string): string[] {
	if (!text) return [];
	const seen = new Set<string>();
	const urls: string[] = [];
	for (const match of text.matchAll(URL_CANDIDATE_RE)) {
		const cleaned = trimTrailingPunctuation(match[0]);
		const href = safeUrl(cleaned);
		if (!href || seen.has(href)) continue;
		seen.add(href);
		urls.push(href);
	}
	return urls;
}

/**
 * Splits plain text into alternating text and safe link tokens so UI can render clickable
 * inline links without `{@html}`. Always preserves every character of the input.
 */
export function tokenizeTextWithLinks(text: string): TextLinkToken[] {
	if (!text) return [];
	const tokens: TextLinkToken[] = [];
	let cursor = 0;

	const pushText = (value: string) => {
		if (!value) return;
		const prev = tokens[tokens.length - 1];
		if (prev && prev.type === 'text') {
			prev.value += value;
		} else {
			tokens.push({ type: 'text', value });
		}
	};

	for (const match of text.matchAll(URL_CANDIDATE_RE)) {
		const index = match.index ?? 0;
		if (index > cursor) {
			pushText(text.slice(cursor, index));
		}
		const raw = match[0];
		const cleaned = trimTrailingPunctuation(raw);
		const trailing = raw.slice(cleaned.length);
		const href = safeUrl(cleaned);
		if (href) {
			tokens.push({ type: 'link', value: cleaned, href });
			pushText(trailing);
		} else {
			pushText(raw);
		}
		cursor = index + raw.length;
	}

	if (cursor < text.length) {
		pushText(text.slice(cursor));
	}
	return tokens;
}

function normalizeHost(hostname: string): string {
	return hostname.toLowerCase().replace(/^www\./, '');
}

/**
 * Extracts a strict 11-character YouTube video ID from common YouTube URL shapes.
 */
export function youtubeVideoId(rawUrl: string): string | null {
	const href = safeUrl(rawUrl);
	if (!href) return null;
	const parsed = new URL(href);
	const host = normalizeHost(parsed.hostname);
	const segments = parsed.pathname.split('/').filter(Boolean);

	let candidate: string | null = null;

	if (host === 'youtu.be') {
		candidate = segments[0] ?? null;
	} else if (
		host === 'youtube.com' ||
		host === 'm.youtube.com' ||
		host === 'music.youtube.com' ||
		host === 'youtube-nocookie.com'
	) {
		if (segments[0] === 'watch') {
			candidate = parsed.searchParams.get('v');
		} else if (segments[0] === 'shorts' || segments[0] === 'embed') {
			candidate = segments[1] ?? null;
		}
	}

	if (candidate && YOUTUBE_ID_RE.test(candidate)) {
		return candidate;
	}
	return null;
}

function youtubeThumbnailUrl(videoId: string): string {
	return `https://i.ytimg.com/vi/${videoId}/mqdefault.jpg`;
}

function matchHost(host: string, domain: string): boolean {
	return host === domain || host.endsWith(`.${domain}`);
}

function classifyPlatform(
	parsed: URL,
	materialType?: string
): { siteLabel: string; kind: LinkPreviewKind } {
	const host = normalizeHost(parsed.hostname);
	const path = parsed.pathname.toLowerCase();
	const mat = (materialType ?? '').toLowerCase();

	if (
		host === 'youtu.be' ||
		host === 'youtube.com' ||
		host === 'm.youtube.com' ||
		host === 'music.youtube.com' ||
		host === 'youtube-nocookie.com'
	) {
		return { siteLabel: 'YouTube', kind: 'youtube' };
	}

	if (host === 'docs.google.com') {
		if (path.startsWith('/document')) return { siteLabel: 'Google Docs', kind: 'doc' };
		if (path.startsWith('/presentation')) return { siteLabel: 'Google Slides', kind: 'slides' };
		if (path.startsWith('/spreadsheets')) return { siteLabel: 'Google Sheets', kind: 'sheets' };
		if (path.startsWith('/forms')) return { siteLabel: 'Google Forms', kind: 'form' };
		return { siteLabel: 'Google Docs', kind: 'doc' };
	}

	if (host === 'forms.gle') {
		return { siteLabel: 'Google Forms', kind: 'form' };
	}

	if (host === 'drive.google.com') {
		if (mat.includes('pdf')) return { siteLabel: 'Google Drive', kind: 'pdf' };
		if (mat.includes('slide')) return { siteLabel: 'Google Slides', kind: 'slides' };
		if (mat.includes('sheet')) return { siteLabel: 'Google Sheets', kind: 'sheets' };
		if (mat.includes('doc')) return { siteLabel: 'Google Docs', kind: 'doc' };
		return { siteLabel: 'Google Drive', kind: 'drive' };
	}

	const isPdf = path.endsWith('.pdf') || mat.includes('pdf');
	const kind: LinkPreviewKind = isPdf ? 'pdf' : 'link';

	if (matchHost(host, 'desmos.com')) return { siteLabel: 'Desmos', kind };
	if (matchHost(host, 'khanacademy.org')) return { siteLabel: 'Khan Academy', kind };
	if (matchHost(host, 'quizlet.com')) return { siteLabel: 'Quizlet', kind };
	if (host === 'apclassroom.collegeboard.org') return { siteLabel: 'AP Classroom', kind };
	if (matchHost(host, 'collegeboard.org')) return { siteLabel: 'College Board', kind };
	if (matchHost(host, 'kahoot.it') || matchHost(host, 'kahoot.com')) return { siteLabel: 'Kahoot', kind };
	if (matchHost(host, 'gimkit.com')) return { siteLabel: 'Gimkit', kind };
	if (matchHost(host, 'edpuzzle.com')) return { siteLabel: 'Edpuzzle', kind };
	if (matchHost(host, 'padlet.com')) return { siteLabel: 'Padlet', kind };
	if (matchHost(host, 'github.com')) return { siteLabel: 'GitHub', kind };
	if (matchHost(host, 'wikipedia.org')) return { siteLabel: 'Wikipedia', kind };

	if (isPdf) return { siteLabel: 'PDF', kind: 'pdf' };

	if (mat.includes('youtube') || mat.includes('video')) return { siteLabel: host, kind: 'youtube' };
	if (mat.includes('form')) return { siteLabel: host, kind: 'form' };
	if (mat.includes('slide')) return { siteLabel: host, kind: 'slides' };
	if (mat.includes('sheet')) return { siteLabel: host, kind: 'sheets' };
	if (mat.includes('drive')) return { siteLabel: host, kind: 'drive' };

	return { siteLabel: host, kind: 'link' };
}

function stripTrailingSlash(url: string): string {
	return url.replace(/\/+$/, '');
}

function decodeSegment(seg: string): string {
	try {
		return decodeURIComponent(seg);
	} catch {
		return seg;
	}
}

function deriveReadableTitle(parsed: URL, host: string, siteLabel: string, kind: LinkPreviewKind): string {
	if (kind === 'youtube') {
		return 'YouTube video';
	}
	const segments = parsed.pathname.split('/').filter(Boolean);
	if (segments.length === 0) {
		return siteLabel !== host ? siteLabel : host;
	}
	const last = decodeSegment(segments[segments.length - 1]);
	// Prefer a clean filename or human-readable slug over bare numeric/opaque IDs.
	const isOpaqueId =
		/^[A-Za-z0-9_-]{20,}$/.test(last) ||
		/^(view|edit|preview|usp|open|sharing)$/i.test(last) ||
		/^\d+$/.test(last);

	if (last && !isOpaqueId) {
		const cleaned = last
			.replace(/[_]+/g, ' ')
			.replace(/-(?=[a-zA-Z])/g, ' ')
			.replace(/\s+/g, ' ')
			.trim();
		if (cleaned.length > 0 && cleaned.length <= 120) {
			return cleaned;
		}
	}

	const pathSummary = segments.slice(0, 2).map(decodeSegment).join('/');
	const summary = `${host}/${pathSummary}`;
	return summary.length > 80 ? `${summary.slice(0, 77)}...` : summary;
}

/**
 * Builds a client-side link preview descriptor for a URL (optionally enriched with Google
 * Classroom material metadata). Returns `null` if `rawUrl` is not a valid `http:`/`https:` URL.
 */
export function describeLinkPreview(
	rawUrl: string,
	material?: LinkPreviewMaterial
): LinkPreview | null {
	const href = safeUrl(rawUrl);
	if (!href) return null;

	const parsed = new URL(href);
	const hostname = normalizeHost(parsed.hostname);
	const { siteLabel, kind } = classifyPlatform(parsed, material?.material_type);

	const rawTitle = typeof material?.title === 'string' ? material.title.trim() : '';
	const normHref = stripTrailingSlash(href);
	const normRawUrl = stripTrailingSlash(rawUrl.trim());
	const hasMeaningfulTitle =
		rawTitle.length > 0 &&
		stripTrailingSlash(rawTitle) !== normHref &&
		stripTrailingSlash(rawTitle) !== normRawUrl;

	const title = hasMeaningfulTitle
		? rawTitle
		: deriveReadableTitle(parsed, hostname, siteLabel, kind);

	const safeThumb = safeUrl(material?.thumbnail_url, true);
	const ytId = youtubeVideoId(href);
	const thumbnailUrl = safeThumb ?? (ytId ? youtubeThumbnailUrl(ytId) : null);

	return {
		href,
		hostname,
		title,
		siteLabel,
		kind: ytId ? 'youtube' : kind,
		thumbnailUrl
	};
}
