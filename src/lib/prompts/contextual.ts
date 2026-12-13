/**
 * When Raven offers to connect Minga or Google Classroom beside the thing that needs it (#46).
 * Pure (no DOM, no Svelte, no `$lib/api`) so `node --test` can run it. `ContextualPrompt.svelte`
 * gathers the facts and renders the result.
 *
 * Rules: one prompt at a time, one factual line, one action, and "Dismiss" is remembered on this
 * device. Nothing here nags: a dismissed prompt stays dismissed.
 */

export type ContextualPromptId = 'minga' | 'classroom';

/** FlexTime registration, as far as Raven knows it for a student who hasn't connected Minga. */
export interface FlexRegistrationFacts {
	/** Registration is open now. */
	open: boolean;
	/** When it is expected to open, if known. */
	opensAt: Date | null;
	/** A FlexTime period is coming up, even if its registration time isn't known. */
	periodUpcoming: boolean;
}

export interface ContextualFacts {
	now: Date;
	/** Phones can't set up Classroom (Apps Script needs a computer). */
	isMobile: boolean;
	/** `null` while unknown: nothing is offered until it's known. */
	mingaConnected: boolean | null;
	flextime: FlexRegistrationFacts | null;
	/** `null` while unknown. */
	classroomConnected: boolean | null;
	/** How many StudentVUE classes the student has. */
	studentVueClasses: number;
	/** Missing plus upcoming StudentVUE work across those classes. */
	missingCount: number;
	/** Which prompts the student already dismissed on this device. */
	dismissed: ReadonlySet<ContextualPromptId> | readonly ContextualPromptId[];
}

export interface ContextualPrompt {
	id: ContextualPromptId;
	/** One factual line. */
	message: string;
	/** Verb plus object. */
	cta: string;
	href: string;
}

const DAY_MS = 24 * 60 * 60 * 1000;

/** Whether registration opens in the next 24 hours. A time already past counts as open, not as "soon". */
export function opensWithinDay(opensAt: Date | null, now: Date): boolean {
	if (!opensAt) return false;
	const wait = opensAt.getTime() - now.getTime();
	return wait >= 0 && wait <= DAY_MS;
}

function has(set: ContextualFacts['dismissed'], id: ContextualPromptId): boolean {
	return Array.isArray(set) ? set.includes(id) : (set as ReadonlySet<ContextualPromptId>).has(id);
}

/** Minga: not connected, and FlexTime registration is open or about to be. */
export function mingaPrompt(facts: ContextualFacts): ContextualPrompt | null {
	const { flextime: flex, mingaConnected, now } = facts;
	if (mingaConnected !== false || !flex || has(facts.dismissed, 'minga')) return null;

	const soon = opensWithinDay(flex.opensAt, now);
	if (!flex.open && !soon && !flex.periodUpcoming) return null;

	return {
		id: 'minga',
		message: flex.open
			? 'FlexTime registration is open. Raven can sign you up automatically.'
			: 'FlexTime registration opens soon. Raven can sign you up automatically.',
		cta: 'Connect Minga',
		href: '/flextime'
	};
}

/** Classroom: on a computer, not connected, and StudentVUE has classes (best when work is missing). */
export function classroomPrompt(facts: ContextualFacts): ContextualPrompt | null {
	if (facts.isMobile || facts.classroomConnected !== false || has(facts.dismissed, 'classroom')) return null;
	if (facts.studentVueClasses <= 0) return null;

	const n = facts.missingCount;
	return {
		id: 'classroom',
		message:
			n > 0
				? `StudentVUE lists ${n} missing or upcoming ${n === 1 ? 'assignment' : 'assignments'}. Google Classroom shows the classwork behind them.`
				: 'Google Classroom adds your classwork and due dates beside your grades.',
		cta: 'Connect Google Classroom',
		href: '/settings/classroom'
	};
}

/** The one prompt to show, or none. Minga wins: its window is time-limited. */
export function contextualPrompt(facts: ContextualFacts, only?: ContextualPromptId): ContextualPrompt | null {
	if (only === 'minga') return mingaPrompt(facts);
	if (only === 'classroom') return classroomPrompt(facts);
	return mingaPrompt(facts) ?? classroomPrompt(facts);
}

// --- Dismissal, per device -------------------------------------------------

const KEY_PREFIX = 'raven-contextual-dismissed:';

export const dismissalKey = (id: ContextualPromptId) => `${KEY_PREFIX}${id}`;

/** What was saved means "dismissed". */
export function isContextualDismissed(saved: string | null): boolean {
	return saved === '1';
}

export function readContextualDismissals(storage?: Pick<Storage, 'getItem'>): ContextualPromptId[] {
	try {
		const store = storage ?? localStorage;
		return (['minga', 'classroom'] as const).filter((id) => isContextualDismissed(store.getItem(dismissalKey(id))));
	} catch {
		return [];
	}
}

export function saveContextualDismissal(id: ContextualPromptId, storage?: Pick<Storage, 'setItem'>): void {
	try {
		(storage ?? localStorage).setItem(dismissalKey(id), '1');
	} catch {
		// The choice just isn't remembered.
	}
}
