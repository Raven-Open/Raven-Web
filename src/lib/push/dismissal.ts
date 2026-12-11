/** Remembers that the student closed the "turn on notifications" prompt, in this browser. */

const KEY = 'raven-notify-prompt';

export type Dismissal = 'tomorrow' | 'never';

function localDay(date: Date): string {
	return `${date.getFullYear()}-${date.getMonth() + 1}-${date.getDate()}`;
}

/** What gets saved: `never`, or the day it was put off on. */
export function dismissalValue(choice: Dismissal, now: Date): string {
	return choice === 'never' ? 'never' : localDay(now);
}

/** Whether the prompt stays hidden: for good, or for the rest of the day it was put off on. */
export function isDismissed(saved: string | null, now: Date): boolean {
	return saved === 'never' || saved === localDay(now);
}

export function readPromptDismissed(): boolean {
	try {
		return isDismissed(localStorage.getItem(KEY), new Date());
	} catch {
		return false;
	}
}

export function saveDismissal(choice: Dismissal): void {
	try {
		localStorage.setItem(KEY, dismissalValue(choice, new Date()));
	} catch {
		// The choice just isn't remembered.
	}
}
