import type { Flag } from './generated/flags.ts';

/**
 * Whether `flag` is on for the user `/auth/me` described. Pure, so `node --test` runs it.
 * An older server sends no `flags`, and a signed-out visitor has no user: both mean off.
 */
export function userHasFlag(user: { flags?: Flag[] | null } | null | undefined, flag: Flag): boolean {
	return Array.isArray(user?.flags) && user.flags.includes(flag);
}
