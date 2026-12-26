import {
	deleteAccount as apiDeleteAccount,
	getMe,
	logout as apiLogout,
	logoutAll as apiLogoutAll,
	type AuthUser
} from '$lib/api/auth';
import { isAccountSwitch, isUnauthorizedError } from '$lib/auth/guard';
import { clearLastUser, readLastUser, writeLastUser } from '$lib/auth/lastUser';
import { clearAllAttendanceCaches } from '$lib/attendance/cache';
import { clearAllCollapsedSections } from '$lib/due/collapsed';
import { clearAllFlexCaches } from '$lib/flextime/cache';
import { clearAllRestoreState } from '$lib/navigation/restore';
import { privacyStore } from '$lib/stores/privacy.svelte';
import { applyAppBadge } from '$lib/pwa/badge';
import { clearRealGradesSeen } from '$lib/push/prompt';
import { removePush } from '$lib/push/subscription';
import { classroomStore } from '$lib/stores/classroom.svelte';
import { ignoredDueStore } from '$lib/stores/ignoredDue.svelte';
import { notificationsStore } from '$lib/stores/notifications.svelte';
import { studentVueStore } from '$lib/stores/studentvue.svelte';
import { themeStore } from '$lib/stores/theme.svelte';
import { todayStore } from '$lib/stores/today.svelte';
import { uiStore } from '$lib/stores/ui.svelte';
import { clearAllProfileCaches } from '$lib/studentvue/profileCache';
import { userFlagVariant } from '$lib/userFlags';

class AuthStore {
	user = $state<AuthUser | null>(null);
	loading = $state(false);
	initialized = $state(false);
	/** One-time signup backup codes held strictly in memory (never persisted to storage). */
	pendingBackupCodes = $state<string[] | null>(null);
	/** One-shot message to show after navigation (e.g. a backup code was just used). */
	notice = $state<string | null>(null);
	/** The server just handed the student's login back to the background worker (sync was paused). */
	syncResumed = $state(false);
	/** The session is "keep me logged in". Starts from the device's hint; the server confirms it. */
	persistent = $state(readLastUser()?.persistent ?? false);
	/** A check already on its way, shared so the layout and a page don't ask twice. */
	private inflightMe: Promise<AuthUser | null> | null = null;

	constructor() {
		// Blur and class colors apply from this device's copy until the server answers.
		const hint = readLastUser();
		if (hint) privacyStore.openHint(hint.userId);
	}

	/**
	 * Asks the server who is signed in. Returns null only on a real 401 (and then wipes this device's
	 * hint and cached data). Offline, 5xx, 429 and aborts throw and leave everything as it was.
	 */
	refreshMe(): Promise<AuthUser | null> {
		this.inflightMe ??= this.fetchMe().finally(() => {
			this.inflightMe = null;
		});
		return this.inflightMe;
	}

	private async fetchMe(): Promise<AuthUser | null> {
		this.loading = true;
		try {
			const profile = await getMe();
			// Another account on this device: its cached data is not this student's.
			if (isAccountSwitch(readLastUser(), profile.id)) this.wipeLocal();
			this.user = profile;
			if (profile.sync_resumed) this.syncResumed = true;
			this.initialized = true;
			this.persistent = profile.session_persistent ?? this.persistent;
			this.remember(profile);
			privacyStore.hydrateFromUser(profile, this.persistent);
			themeStore.setPalette(userFlagVariant(profile, 'color_palette'));
			ignoredDueStore.syncUser(profile.id);
			uiStore.recordStandaloneLaunch();
			return profile;
		} catch (err) {
			this.initialized = true;
			if (isUnauthorizedError(err)) {
				this.user = null;
				this.wipeLocal();
				return null;
			}
			throw err;
		} finally {
			this.loading = false;
		}
	}

	/** Signs a student in (or out, with null). `persistent` is the "keep me logged in" choice. */
	setUser(profile: AuthUser | null, options?: { persistent?: boolean }): void {
		this.initialized = true;
		if (profile === null) {
			this.user = null;
			this.wipeLocal();
			return;
		}
		if (isAccountSwitch(readLastUser(), profile.id)) this.wipeLocal();
		this.user = profile;
		this.persistent = options?.persistent ?? profile.session_persistent ?? this.persistent;
		this.remember(profile);
		privacyStore.hydrateFromUser(profile, this.persistent);
		themeStore.setPalette(userFlagVariant(profile, 'color_palette'));
		ignoredDueStore.syncUser(profile.id);
	}

	/** Updates fields of the signed-in user after the server accepted the change. */
	patchUser(fields: Partial<AuthUser>): void {
		if (!this.user) return;
		this.user = { ...this.user, ...fields };
		if ('onboarding_completed' in fields) this.remember(this.user);
		// The palette is a flag variant, so new flags recolor the app at once.
		if ('flags' in fields || 'flag_variants' in fields) {
			themeStore.setPalette(userFlagVariant(this.user, 'color_palette'));
		}
	}

	/** Saves the small hint that lets the next visit open the app at once. */
	private remember(profile: Pick<AuthUser, 'id' | 'onboarding_completed'>): void {
		writeLastUser({
			userId: profile.id,
			onboardingCompleted: profile.onboarding_completed,
			persistent: this.persistent,
			updatedAt: Date.now()
		});
	}

	/** Logout, logout-all, delete, any 401 or an account switch: no hint and no cached grades stay. */
	private wipeLocal(): void {
		clearLastUser();
		this.persistent = false;
		privacyStore.reset();
		themeStore.setPalette(null);
		// A pending toast commit (Next steps dismiss) must not fire under the next session or after logout.
		uiStore.clearToastWithoutCommit();
		// Unsaved assignment drafts, scroll and tab memory must not leak to the next person on this tab.
		clearAllRestoreState();
		studentVueStore.reset();
		classroomStore.reset();
		notificationsStore.reset();
		todayStore.reset();
		ignoredDueStore.reset();
		clearAllProfileCaches();
		clearAllFlexCaches();
		clearAllAttendanceCaches();
		clearAllCollapsedSections();
		clearRealGradesSeen();
		void applyAppBadge(0);
	}

	setPendingBackupCodes(codes: string[]): void {
		this.pendingBackupCodes = [...codes];
	}

	clearPendingBackupCodes(): void {
		this.pendingBackupCodes = null;
	}

	setNotice(message: string): void {
		this.notice = message;
	}

	dismissNotice(): void {
		this.notice = null;
	}

	/** Clears local state only once the server session is gone (success or 401). */
	private async endSession(request: () => Promise<void>): Promise<void> {
		try {
			await request();
		} catch (err) {
			if (!isUnauthorizedError(err)) {
				throw err;
			}
		}
		this.user = null;
		this.pendingBackupCodes = null;
		this.notice = null;
		this.syncResumed = false;
		this.wipeLocal();
	}

	/** This browser stops getting the account's notifications, while it can still say so. */
	async logout(): Promise<void> {
		await removePush();
		await this.endSession(apiLogout);
	}

	async logoutAll(): Promise<void> {
		await removePush();
		await this.endSession(apiLogoutAll);
	}

	/** Unlike logging out, a 401 here means nothing was deleted, so it is passed on. */
	async deleteAccount(password: string): Promise<void> {
		await apiDeleteAccount(password);
		await removePush();
		await this.endSession(async () => {});
	}
}

export const authStore = new AuthStore();
