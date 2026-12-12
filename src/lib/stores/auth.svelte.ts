import {
	deleteAccount as apiDeleteAccount,
	getMe,
	logout as apiLogout,
	logoutAll as apiLogoutAll,
	type AuthUser
} from '$lib/api/auth';
import { ApiError } from '$lib/api/client';
import { removePush } from '$lib/push/subscription';
import { classroomStore } from '$lib/stores/classroom.svelte';
import { studentVueStore } from '$lib/stores/studentvue.svelte';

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

	async refreshMe(): Promise<AuthUser | null> {
		this.loading = true;
		try {
			const profile = await getMe();
			this.user = profile;
			if (profile.sync_resumed) this.syncResumed = true;
			this.initialized = true;
			return profile;
		} catch (err) {
			if (err instanceof ApiError && err.status === 401) {
				this.user = null;
				this.initialized = true;
				return null;
			}
			this.initialized = true;
			throw err;
		} finally {
			this.loading = false;
		}
	}

	setUser(profile: AuthUser | null): void {
		this.user = profile;
		this.initialized = true;
	}

	/** Updates fields of the signed-in user after the server accepted the change. */
	patchUser(fields: Partial<AuthUser>): void {
		if (this.user) this.user = { ...this.user, ...fields };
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
			if (!(err instanceof ApiError && err.status === 401)) {
				throw err;
			}
		}
		this.user = null;
		this.pendingBackupCodes = null;
		this.notice = null;
		this.syncResumed = false;
		studentVueStore.reset();
		classroomStore.reset();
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
