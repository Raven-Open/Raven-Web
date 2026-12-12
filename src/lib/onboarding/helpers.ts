/** The five onboarding steps, in order. Account creation and backup codes aren't part of it. */
export const ONBOARDING_STEPS = ['StudentVUE', 'Google Classroom', 'Minga', 'Notifications', 'Done'] as const;

export type OnboardingStep = 1 | 2 | 3 | 4 | 5;

/** Pleasanton's StudentVUE password page (TECH.md "Signing in with Google"). */
export const PLEASANTON_PASSWORD_HELP_URL = 'https://ca-pleas-psv.edupoint.com/PXP2_Password_Help.aspx';

/** Minga's email sign-in page. */
export const MINGA_EMAIL_URL = 'https://app.minga.io/landing/email';

/**
 * The password page of the district whose StudentVUE site a student pasted any link from:
 * the same address with the path swapped for `/PXP2_Password_Help.aspx`. Null when it isn't a web link.
 */
export function districtPasswordHelpUrl(pasted: string): string | null {
	const text = pasted.trim();
	if (!text) return null;
	let url: URL;
	try {
		url = new URL(/^[a-z][a-z0-9+.-]*:/i.test(text) ? text : `https://${text}`);
	} catch {
		return null;
	}
	if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;
	if (!url.hostname.includes('.') || url.username || url.password) return null;
	return `${url.protocol}//${url.host}/PXP2_Password_Help.aspx`;
}

export interface HelpBack {
	href: string;
	label: string;
}

/**
 * Where a password help page's back button goes, from its `?from=` value. The pages open from
 * sign up, onboarding and Settings, so the value is checked against these and nothing else.
 */
export function helpBack(service: 'studentvue' | 'minga', from: string | null): HelpBack {
	if (service === 'studentvue') {
		return from === 'settings'
			? { href: '/settings', label: 'Back to settings' }
			: from === 'onboarding'
				? { href: '/onboarding/studentvue', label: 'Back to StudentVUE' }
				: { href: '/signup', label: 'Back to sign up' };
	}
	return from === 'settings'
		? { href: '/settings', label: 'Back to settings' }
		: from === 'flextime'
			? { href: '/flextime', label: 'Back to FlexTime' }
			: { href: '/onboarding/minga', label: 'Back to Connect Minga' };
}

export interface IntegrationState {
	studentvue: boolean;
	classroom: boolean;
	minga: boolean;
	notifications: boolean;
}

export interface DoneRow {
	key: keyof IntegrationState;
	name: string;
	ok: boolean;
	text: string;
}

/** The wording for each integration on the last step; a cross says where to finish it. */
export function doneRows(state: IntegrationState): DoneRow[] {
	return [
		{
			key: 'studentvue',
			name: 'StudentVUE',
			ok: state.studentvue,
			text: state.studentvue ? 'Grades and attendance are syncing.' : 'Not connected.'
		},
		{
			key: 'classroom',
			name: 'Google Classroom',
			ok: state.classroom,
			text: state.classroom
				? 'Classes, announcements and assignments are syncing.'
				: 'Not set up yet. Do it on a computer: Settings → Google Classroom (about 5 minutes).'
		},
		{
			key: 'minga',
			name: 'Minga',
			ok: state.minga,
			text: state.minga
				? 'FlexTime auto-signup is ready. Pick your choices on the FlexTime page.'
				: 'Not connected. Connect it from the FlexTime page.'
		},
		{
			key: 'notifications',
			name: 'Notifications',
			ok: state.notifications,
			text: state.notifications ? 'On for this device.' : 'Off. Turn them on in Settings.'
		}
	];
}

/** Minga says no with one of these statuses when the email or password is wrong. */
export function isMingaCredentialRejection(status: number): boolean {
	return status === 400 || status === 401 || status === 403 || status === 422;
}

export interface ResumeState {
	classroom: boolean;
	minga: boolean;
	notifications: boolean;
}

/**
 * Where an unfinished onboarding picks up: the first step not done yet. Skipped steps aren't
 * remembered, so they're offered again. StudentVUE is already done by signup.
 */
export function resumePath(state: ResumeState): string {
	if (!state.classroom) return '/onboarding/classroom';
	if (!state.minga) return '/onboarding/minga';
	if (!state.notifications) return '/onboarding/notifications';
	return '/onboarding/done';
}
