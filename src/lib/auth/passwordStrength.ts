export type PasswordStrengthScore = 0 | 1 | 2 | 3 | 4;

export interface PasswordStrength {
	score: PasswordStrengthScore;
	label: '' | 'Weak' | 'Fair' | 'Good' | 'Strong';
}

const LABELS: Record<PasswordStrengthScore, PasswordStrength['label']> = {
	0: '',
	1: 'Weak',
	2: 'Fair',
	3: 'Good',
	4: 'Strong'
};

/** 0–4 bars: length first, then character-class variety. 8 characters is the rule. */
export function evaluatePasswordStrength(password: string): PasswordStrength {
	const length = [...password].length;
	if (length === 0) return { score: 0, label: LABELS[0] };
	if (length < 8) return { score: 1, label: LABELS[1] };

	const kinds = [/[a-z]/, /[A-Z]/, /\d/, /[^A-Za-z0-9]/].filter((re) => re.test(password)).length;
	const score = Math.min(4, 2 + Number(length >= 12) + Number(kinds >= 3)) as PasswordStrengthScore;
	return { score, label: LABELS[score] };
}
