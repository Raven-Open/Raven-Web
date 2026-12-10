export type ClassAccent = 'bio' | 'history' | 'math' | 'art' | 'english';
export type ClassIcon = ClassAccent | 'school';

const ACCENTS: ClassAccent[] = ['bio', 'history', 'math', 'art', 'english'];

const KEYWORDS: [RegExp, ClassAccent][] = [
	[/\b(bio|chem|physic|science|environment|anatomy|geolog)/i, 'bio'],
	[/\b(histor|social|gov|econ|geograph|civics|psych)/i, 'history'],
	[/\b(math|algebra|geometr|calc|stat|trig|compsci|computer|coding|engineer)/i, 'math'],
	[/\b(art|music|band|choir|orchestra|drama|theat|dance|photo|design)/i, 'art'],
	[/\b(english|lit|writing|compos|journal|speech|language|spanish|french|latin|mandarin)/i, 'english']
];

function matchedSubject(name: string): ClassAccent | null {
	for (const [pattern, accent] of KEYWORDS) {
		if (pattern.test(name)) return accent;
	}
	return null;
}

/** Subject icon for a class: keyword match, or a generic school icon when no subject matches. */
export function classIcon(name: string): ClassIcon {
	return matchedSubject(name) ?? 'school';
}

/** Stable accent color for a class: subject keywords first, then a hash of the name. */
export function classAccent(name: string): ClassAccent {
	const matched = matchedSubject(name);
	if (matched) return matched;
	let hash = 2166136261;
	for (const ch of name.toLowerCase()) {
		hash ^= ch.codePointAt(0) ?? 0;
		hash = Math.imul(hash, 16777619) >>> 0;
	}
	return ACCENTS[hash % ACCENTS.length];
}

export function accentVar(name: string): string {
	return `var(--color-class-${classAccent(name)})`;
}
