/**
 * Settings' line under Notifications while they're off (FIX-PLAN #88). It names only what the
 * student's connections can actually send: a grade alert needs StudentVUE, a FlexTime failure
 * needs Minga. No framework imports, so `node --test` runs it directly.
 */
export interface OffHintInput {
	/** StudentVUE is connected, so grade alerts are possible. */
	grades: boolean;
	/** Minga is connected, so FlexTime sign-up alerts are possible. */
	flextime: boolean;
}

export function notificationsOffHint({ grades, flextime }: OffHintInput): string {
	if (grades && flextime) return 'Off. Get a ping when a grade posts or a FlexTime sign-up fails.';
	if (grades) return 'Off. Get a ping when a grade posts.';
	if (flextime) return 'Off. Get a ping when a FlexTime sign-up fails.';
	return 'Off.';
}
