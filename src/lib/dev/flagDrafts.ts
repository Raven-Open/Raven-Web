import type { DevFlag } from '../api/dev.ts';

/** What the student typed for one flag, before saving. */
export type FlagDraft = Pick<DevFlag, 'stage' | 'variant' | 'note'>;

/** The form's starting values for a saved flag. A variant the flag doesn't offer reads as none. */
export function draftOf(saved: DevFlag): FlagDraft {
	return {
		stage: saved.stage,
		variant: saved.variants.includes(saved.variant) ? saved.variant : '',
		note: saved.note
	};
}

/** True when the draft differs from what the server has. */
export function isDirty(saved: DevFlag, draft: FlagDraft): boolean {
	const start = draftOf(saved);
	return start.stage !== draft.stage || start.variant !== draft.variant || start.note !== draft.note;
}

/** True when the draft turns a versioned flag on without a variant, which the server refuses. */
export function needsVariant(saved: DevFlag, draft: FlagDraft): boolean {
	return draft.stage !== 'off' && saved.variants.length > 0 && !saved.variants.includes(draft.variant);
}

/** Replaces one flag in the list with the server's saved copy (by name); other flags are untouched. */
export function withSaved(flags: DevFlag[], saved: DevFlag): DevFlag[] {
	return flags.map((f) => (f.name === saved.name ? saved : f));
}
