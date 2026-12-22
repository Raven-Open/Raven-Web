/**
 * The steps already banked before a setup rail (e.g. Classroom's 3 steps) starts, ticked
 * and in order. StudentVUE is only listed when it really is connected.
 */
export function bankedSteps(opts: { studentvueConnected: boolean }): string[] {
	return opts.studentvueConnected ? ['Account', 'StudentVUE'] : ['Account'];
}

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
 * sign up, FlexTime, onboarding and Settings, so the value is checked against these and nothing else.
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
		: { href: '/flextime', label: 'Back to FlexTime' };
}

export interface ResumeState {
	studentvue: boolean;
}

/**
 * Where an old bookmark to a removed page goes. Next steps (on Classes) replaced the last four
 * onboarding steps, so each one opens the place that now does its job. `/verify-email` goes to
 * the root, which routes by session, until Raven sends email.
 */
export function retiredRouteTarget(pathname: string): string {
	const path = pathname.replace(/\/+$/, '');
	if (path === '/verify-email') return '/';
	if (path === '/onboarding/classroom') return '/settings/classroom';
	if (path === '/onboarding/minga') return '/flextime';
	if (path === '/onboarding/notifications') return '/settings';
	return '/classes';
}

/** The privacy page's header action: only a visitor with no session is offered "Log in". */
export function privacyHeaderLink(signedIn: boolean): HelpBack {
	return signedIn ? { href: '/', label: 'Back to Raven' } : { href: '/login', label: 'Log in' };
}

/** Where a signup submit is: `checking` while the server signs in to StudentVUE, then `creating`. */
export type SignupStage = 'idle' | 'checking' | 'creating';

/** The submit button's text, also announced while a submit is running. */
export function signupStageLabel(stage: SignupStage): string {
	if (stage === 'checking') return 'Checking StudentVUE…';
	return stage === 'creating' ? 'Creating account…' : 'Create account';
}

/** What a screen reader hears for the strength meter; nothing while the field is empty. */
export function strengthAnnouncement(label: string): string {
	return label ? `Password strength: ${label}` : '';
}

/** An `aria-describedby` value from the ids that are on screen, or undefined when none are. */
export function describedBy(...ids: (string | false | null | undefined)[]): string | undefined {
	return ids.filter(Boolean).join(' ') || undefined;
}

/**
 * Where an unfinished onboarding goes. Classroom, Minga and Notifications aren't mandatory any
 * more (they live in Next steps and Settings), so a student with StudentVUE connected is done
 * and goes straight to their grades. Only a missing StudentVUE login keeps them in onboarding.
 */
export function resumePath(state: ResumeState): string {
	return state.studentvue ? '/classes' : '/onboarding/studentvue';
}

/** The minimal shape of a district in the signup picker. */
export interface DistrictChoice {
	id: string;
	name: string;
}

/** The only district, or null when there are none or several (then a picker is shown). */
export function singleDistrict<T extends DistrictChoice>(districts: readonly T[]): T | null {
	return districts.length === 1 ? districts[0] : null;
}

/** The compact read-only line that replaces the picker when there is one district. */
export function districtLabel(district: DistrictChoice): string {
	return `District: ${district.name}`;
}

/** The district to preselect: the only one, else Pleasanton's, else the first. Empty if none. */
export function defaultDistrictId(districts: readonly DistrictChoice[]): string {
	const only = singleDistrict(districts);
	if (only) return only.id;
	const pleasanton = districts.find((d) => d.name.toLowerCase().includes('pleasanton'));
	return (pleasanton ?? districts[0])?.id ?? '';
}

const EMAIL_SHAPE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** An error for the email field, or null when it's fine. */
export function validateEmail(value: string): string | null {
	const text = value.trim();
	if (!text) return 'Enter your email address.';
	if (!EMAIL_SHAPE.test(text)) return 'Enter a full email address, like name@school.org.';
	return null;
}

/** An error for a new Raven password (at least 8 characters, counted as characters), or null. */
export function validateNewPassword(value: string): string | null {
	return [...value].length < 8 ? 'Use a password with at least 8 characters.' : null;
}

/** An error for an existing password field that can't be empty, or null. */
export function validateRequiredPassword(value: string, message = 'Enter your password.'): string | null {
	return value ? null : message;
}

/** Login backup codes: five groups of 4, `XXXXX-XXXXX-XXXXX-XXXXX`. */
export const BACKUP_CODE_PATTERN = /^[A-Z0-9]{5}(-[A-Z0-9]{5}){3}$/;

/** Upper-cases a backup code and adds its dashes when 20 characters were typed or pasted without. */
export function normalizeBackupCode(raw: string): string {
	const compact = raw.toUpperCase().replace(/[^A-Z0-9]/g, '');
	if (compact.length !== 20) return raw.trim().toUpperCase();
	return compact.match(/.{5}/g)!.join('-');
}

/** An error for the backup code field, or null. */
export function validateBackupCode(value: string): string | null {
	return BACKUP_CODE_PATTERN.test(normalizeBackupCode(value))
		? null
		: 'Enter a backup code in the format XXXXX-XXXXX-XXXXX-XXXXX.';
}

/**
 * Validate on blur: nothing is shown while the first characters are typed, the error appears
 * once the student leaves the field (or tries to submit), then follows the value live so it
 * disappears the moment the value is fine.
 */
export function blurError(touched: boolean, value: string, validate: (value: string) => string | null): string | null {
	return touched ? validate(value) : null;
}

/** A student gets their first real grades within this long after signup (#42a). */
export const FIRST_GRADES_BUDGET_MS = 60_000;

/**
 * Milliseconds from signup to the first real grades, or null when the start is unknown or in
 * the future (a clock change).
 */
export function signupToGradesMs(startedAt: number | null, now: number): number | null {
	if (startedAt === null || !Number.isFinite(startedAt) || !Number.isFinite(now) || now < startedAt) return null;
	return Math.round(now - startedAt);
}

/** Whether the first grades came inside `FIRST_GRADES_BUDGET_MS`. */
export function gradesWithinBudget(ms: number | null): boolean {
	return ms !== null && ms <= FIRST_GRADES_BUDGET_MS;
}
