import { updatePreferences, type PreferencesPatch } from '$lib/api/auth';
import {
	classColorsEqual,
	clearAllPrefs,
	normalizePrefs,
	parsePrefs,
	prefsKey,
	readPrefs,
	sanitizeClassColors,
	withClassColor,
	writePrefs
} from '$lib/privacy/prefs';

/**
 * Display preferences that follow the account: grade blur and class colors (#26, #25).
 *
 * The server is the source of truth (`/auth/me`). Until it answers, `openHint` applies this device's
 * cached copy for the last signed-in student. Blur is off unless the account (or that cache) says on.
 * Logout, 401 and an account switch call `reset()` through `authStore`.
 */
class PrivacyStore {
	/** Grades show as blurred blocks until revealed. Off by default, always. */
	blurGrades = $state(false);
	/** Course id -> curated color id. A missing course uses its subject hue. */
	classColors = $state<Record<string, string>>({});

	private userId: string | null = null;
	/** What the server last confirmed; a failed save goes back to this, not to a half-saved guess. */
	private confirmedBlur = false;
	private confirmedColors: Record<string, string> = {};
	private persistent = false;
	/** Save requests go out one at a time, in the order the student made the changes. */
	private queue: Promise<unknown> = Promise.resolve();
	/** The latest change per field; a failed older save must not undo a newer change. */
	private blurSeq = 0;
	private colorsSeq = 0;
	/** Saves still in flight per field. A late `/auth/me` must not overwrite a field that is saving. */
	private pendingBlur = 0;
	private pendingColors = 0;

	constructor() {
		if (typeof window === 'undefined') return;
		window.addEventListener('storage', (event) => {
			if (!this.userId || event.key !== prefsKey(this.userId)) return;
			const parsed = parsePrefs(event.newValue, this.userId);
			if (!parsed) return;
			if (this.pendingBlur === 0) {
				this.blurGrades = parsed.blurGrades;
				this.confirmedBlur = parsed.blurGrades;
				this.blurSeq += 1;
			}
			if (this.pendingColors === 0) {
				this.classColors = parsed.classColors;
				this.confirmedColors = parsed.classColors;
				this.colorsSeq += 1;
			}
		});
	}

	/** Applies this device's cached prefs for `userId` before the server has answered. */
	openHint(userId: string): void {
		this.userId = userId;
		const cached = readPrefs(userId);
		if (!cached) return;
		this.persistent = cached.persistent;
		this.blurGrades = cached.prefs.blurGrades;
		this.classColors = cached.prefs.classColors;
	}

	/** Takes the account's values (`/auth/me`, login, signup). Missing fields keep what is showing. */
	hydrateFromUser(
		user: { id: string; blur_grades?: boolean; class_colors?: Record<string, string> } | null,
		persistent: boolean = this.persistent
	): void {
		if (user === null) {
			this.reset();
			return;
		}
		const sameUser = this.userId === user.id;
		if (!sameUser) {
			// Another account: nothing from the previous one carries over.
			this.blurGrades = false;
			this.classColors = {};
		}
		this.userId = user.id;
		this.persistent = persistent;
		const next = normalizePrefs(user, { blurGrades: this.blurGrades, classColors: this.classColors });
		// A field with a save in flight keeps the student's newer choice; that save's reply decides it.
		if (!sameUser || this.pendingBlur === 0) {
			this.blurGrades = next.blurGrades;
			this.confirmedBlur = next.blurGrades;
			this.blurSeq += 1;
		}
		if (!sameUser || this.pendingColors === 0) {
			this.classColors = next.classColors;
			this.confirmedColors = next.classColors;
			this.colorsSeq += 1;
		}
		this.cache();
	}

	/**
	 * Shows the change at once, saves it, and puts it back if the save fails (the error is thrown so
	 * the caller can say so inline). Only a 401 should leave the page, which the caller decides.
	 */
	async setBlurGrades(enabled: boolean): Promise<void> {
		if (enabled === this.blurGrades) return;
		const seq = ++this.blurSeq;
		this.blurGrades = enabled;
		this.cache();
		this.pendingBlur += 1;
		try {
			const saved = await this.send({ blur_grades: enabled });
			if (saved) {
				this.confirmedBlur = saved.blurGrades;
				if (seq === this.blurSeq) this.blurGrades = saved.blurGrades;
			}
		} catch (err) {
			if (seq === this.blurSeq) this.blurGrades = this.confirmedBlur;
			this.cache();
			throw err;
		} finally {
			this.pendingBlur -= 1;
		}
		this.cache();
	}

	/** Gives a class a curated color, or `null` to go back to its subject hue. Same rules as blur. */
	async setClassColor(courseId: string, colorId: string | null): Promise<void> {
		const previous = this.classColors;
		const next = withClassColor(previous, courseId, colorId);
		if (classColorsEqual(next, previous)) return;
		const seq = ++this.colorsSeq;
		this.classColors = next;
		this.cache();
		this.pendingColors += 1;
		try {
			const saved = await this.send({ class_colors: next });
			if (saved) {
				this.confirmedColors = saved.classColors;
				if (seq === this.colorsSeq) this.classColors = saved.classColors;
			}
		} catch (err) {
			if (seq === this.colorsSeq) this.classColors = this.confirmedColors;
			this.cache();
			throw err;
		} finally {
			this.pendingColors -= 1;
		}
		this.cache();
	}

	/** Back to blur off and no picks, with no copy left on this device. */
	reset(): void {
		this.blurGrades = false;
		this.classColors = {};
		this.confirmedBlur = false;
		this.confirmedColors = {};
		this.userId = null;
		this.persistent = false;
		this.blurSeq += 1;
		this.colorsSeq += 1;
		clearAllPrefs();
	}

	/** Runs one save after the ones before it. Resolves to the saved values. */
	private send(patch: PreferencesPatch) {
		const owner = this.userId;
		const run = this.queue.then(async () => {
			const res = await updatePreferences(patch);
			// A reply that lands after logout or an account switch is not this student's.
			if (owner !== this.userId) return null;
			return {
				blurGrades: res.blur_grades === true,
				classColors: sanitizeClassColors(res.class_colors)
			};
		});
		this.queue = run.catch(() => undefined);
		return run;
	}

	private cache(): void {
		if (this.userId === null) return;
		writePrefs(
			this.userId,
			{ blurGrades: this.blurGrades, classColors: this.classColors },
			this.persistent
		);
	}
}

export const privacyStore = new PrivacyStore();
