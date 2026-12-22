import type { DevFlag } from '../api/dev.ts';

/** What the student typed for one flag, before saving. */
export type FlagDraft = Pick<DevFlag, 'stage' | 'note'>;

/** True when the draft differs from what the server has. */
export function isDirty(saved: DevFlag, draft: FlagDraft): boolean {
	return saved.stage !== draft.stage || saved.note !== draft.note;
}

/** Replaces one flag in the list with the server's saved copy (by name); other flags are untouched. */
export function withSaved(flags: DevFlag[], saved: DevFlag): DevFlag[] {
	return flags.map((f) => (f.name === saved.name ? saved : f));
}
