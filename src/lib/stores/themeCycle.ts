/** The public header toggle's cycle and labels (FIX-PLAN #84). Pure, so `node --test` runs it. */
export type ThemeMode = 'light' | 'dark';
export type ThemePreference = 'system' | ThemeMode;

export const THEME_LABELS: Record<ThemePreference, string> = {
	system: 'System',
	light: 'Light',
	dark: 'Dark'
};

/** The segmented control's options, in the order shown. */
export const THEME_OPTIONS: readonly ThemePreference[] = ['system', 'light', 'dark'];

/**
 * System, then the opposite of what System looks like right now (so the first tap always
 * changes the screen), then what System looks like, then back to System.
 */
export function nextThemePreference(current: ThemePreference, systemDark: boolean): ThemePreference {
	const system: ThemeMode = systemDark ? 'dark' : 'light';
	const opposite: ThemeMode = systemDark ? 'light' : 'dark';
	if (current === 'system') return opposite;
	return current === opposite ? system : 'system';
}
