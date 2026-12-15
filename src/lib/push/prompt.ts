/**
 * Raven's own "turn on notifications" prompt (#48). Pure logic, no DOM or Svelte, so `node --test` runs it.
 *
 * Rules (DESIGN.md §12):
 * - Not before the student has seen real grades.
 * - The browser's permission dialog only ever starts from a tap on "Turn on" (never from this code).
 * - "Never" is as visible and as easy to tap as "Turn on"; "Not now" puts the prompt off until tomorrow.
 */

/** Funnel events for the prompt (#69). */
export const PUSH_PROMPT_EVENTS = {
	shown: 'push_prompt_shown',
	accepted: 'push_prompt_accepted',
	denied: 'push_prompt_denied',
	never: 'push_prompt_never'
} as const;

/**
 * Maps the current app pathname to a one-sentence notification prompt reason.
 * Keeps copy concise and tailored to what that page notifies about.
 */
export function notificationPromptContext(pathname: string): string | null {
	const path = pathname.replace(/\/+$/, '') || '/';
	// Settings has its own on/off control.
	if (path.startsWith('/settings')) return null;
	if (path === '/classes') {
		return 'Turn on notifications for new assignments, announcements, and grade changes.';
	}
	if (path.startsWith('/classes/')) {
		return 'Turn on notifications for changes to this class.';
	}
	if (path.startsWith('/attendance')) {
		return 'Turn on notifications for attendance changes.';
	}
	if (path.startsWith('/flextime')) {
		return 'Turn on notifications so Raven can tell you when a sign-up fails.';
	}
	return 'Turn on notifications so Raven can keep you updated.';
}

export interface PushPromptInput {
	/** `null` while it's still being checked. */
	pushState: 'hidden' | 'unsupported' | 'needs-install' | 'denied' | 'off' | 'on' | null;
	/** The student has seen at least one real grade (see `hasRealGrades`, `hasSeenRealGrades`). */
	hasRealGrades: boolean;
	/** Put off until tomorrow, or never, on this device. */
	dismissed: boolean;
	pathname: string;
}

/**
 * Whether the soft prompt shows. Only where a tap can help: notifications are off here, or an iPhone
 * or iPad needs Raven on the Home Screen first. A blocked or unsupported browser gets no prompt,
 * since nothing Raven asks would change that (Settings explains it).
 */
export function shouldShowPushPrompt({ pushState, hasRealGrades, dismissed, pathname }: PushPromptInput): boolean {
	if (!hasRealGrades || dismissed) return false;
	if (pushState !== 'off' && pushState !== 'needs-install') return false;
	return notificationPromptContext(pathname) !== null;
}

// --- Real grades seen ------------------------------------------------------

/** The part of a class that says whether StudentVUE sent a grade. */
export interface GradedCourse {
	source: 'sv' | 'gc';
	mark: string | null;
	percent: number | null;
	official_percent?: number | null;
}

/** Whether StudentVUE gave any class a grade. Classroom-only classes and Raven's own math don't count. */
export function hasRealGrades(courses: readonly GradedCourse[]): boolean {
	return courses.some((c) => {
		if (c.source !== 'sv') return false;
		// An absent `official_percent` (older server or cache) means `percent` is the portal's number.
		const percent = c.official_percent === undefined ? c.percent : c.official_percent;
		return percent !== null || Boolean(c.mark?.trim());
	});
}

const SEEN_PREFIX = 'raven-notify-grades-seen:';

/** Forgets which accounts saw real grades on this device (logout, 401, account switch). */
export function clearRealGradesSeen(storage?: Pick<Storage, 'length' | 'key' | 'removeItem'>): void {
	try {
		const s = storage ?? localStorage;
		const keys: string[] = [];
		for (let i = 0; i < s.length; i++) {
			const k = s.key(i);
			if (k?.startsWith(SEEN_PREFIX)) keys.push(k);
		}
		keys.forEach((k) => s.removeItem(k));
	} catch {
		// Storage unavailable: nothing was saved.
	}
}

type SeenStorage = Pick<Storage, 'getItem' | 'setItem'>;

/**
 * Remembers on this device that this student has seen real grades. Only the flag is stored (no
 * grades), under the user id, so someone else signing in on the same browser starts without it.
 */
export function markRealGradesSeen(userId: string, storage?: SeenStorage): void {
	try {
		(storage ?? localStorage).setItem(SEEN_PREFIX + userId, '1');
	} catch {
		// Seen again next time the grades load.
	}
}

export function hasSeenRealGrades(userId: string | null | undefined, storage?: Pick<Storage, 'getItem'>): boolean {
	if (!userId) return false;
	try {
		return (storage ?? localStorage).getItem(SEEN_PREFIX + userId) === '1';
	} catch {
		return false;
	}
}
