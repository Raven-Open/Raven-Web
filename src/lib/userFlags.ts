import { FLAG_VARIANTS, type Flag, type FlagVariant } from './generated/flags.ts';

/**
 * Whether `flag` is on for the user `/auth/me` described. Pure, so `node --test` runs it.
 * An older server sends no `flags`, and a signed-out visitor has no user: both mean off.
 */
export function userHasFlag(user: { flags?: Flag[] | null } | null | undefined, flag: Flag): boolean {
	return Array.isArray(user?.flags) && user.flags.includes(flag);
}

/**
 * Which variant of a versioned flag the user gets, or null when it is off. A variant this build
 * doesn't know (a newer server), or none at all (an older one), also means off.
 */
export function userFlagVariant<F extends Flag>(
	user: { flag_variants?: Record<string, string> | null } | null | undefined,
	flag: F
): FlagVariant<F> | null {
	const variant = user?.flag_variants?.[flag];
	const known: readonly string[] = FLAG_VARIANTS[flag];
	return variant !== undefined && known.includes(variant) ? (variant as FlagVariant<F>) : null;
}
