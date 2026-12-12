/** Masks an email address for display, e.g. `maya.lin@lincolnhs.edu` -> `m••••@lincolnhs.edu`. */
export function maskEmail(email: string): string {
	const trimmed = email.trim();
	const at = trimmed.indexOf('@');
	if (at <= 0 || at === trimmed.length - 1) return trimmed;
	const local = trimmed.slice(0, at);
	const domain = trimmed.slice(at);
	const first = [...local][0] ?? '';
	return `${first}••••${domain}`;
}

/** Extracts up to `length` numeric digits from pasted or typed OTP text. */
export function extractOtpDigits(raw: string, length = 6): string[] {
	const digits = raw.replace(/\D/g, '').slice(0, length);
	return [...digits];
}

/** Formats remaining seconds as `m:ss`, e.g. `30` -> `0:30`. */
export function formatCountdown(seconds: number): string {
	const clamped = Math.max(0, Math.floor(seconds));
	const mins = Math.floor(clamped / 60);
	const secs = clamped % 60;
	return `${mins}:${secs.toString().padStart(2, '0')}`;
}
