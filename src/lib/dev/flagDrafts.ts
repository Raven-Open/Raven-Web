import type { DevFlag, DevFlagGroup } from '../api/dev.ts';
import { FLAG_DEPENDENCIES, type Flag, type FlagDependency, type FlagStage } from '../generated/flags.ts';
import { userFlagVariant, userHasFlag } from '../userFlags.ts';

/** What the student typed for one flag, before saving. */
export type FlagDraft = Pick<DevFlag, 'stage' | 'group_id' | 'variant' | 'note'>;

/** The form's starting values for a saved flag. A variant the flag doesn't offer reads as none. */
export function draftOf(saved: DevFlag): FlagDraft {
	return {
		stage: saved.stage,
		group_id: saved.group_id,
		variant: saved.variants.includes(saved.variant) ? saved.variant : '',
		note: saved.note
	};
}

/** True when the draft differs from what the server has. */
export function isDirty(saved: DevFlag, draft: FlagDraft): boolean {
	const start = draftOf(saved);
	return (
		start.stage !== draft.stage ||
		start.group_id !== draft.group_id ||
		start.variant !== draft.variant ||
		start.note !== draft.note
	);
}

/** True when the draft turns a versioned flag on without a variant, which the server refuses. */
export function needsVariant(saved: DevFlag, draft: FlagDraft): boolean {
	const on = draft.stage !== 'off' || draft.group_id !== null;
	return on && saved.variants.length > 0 && !saved.variants.includes(draft.variant);
}

/** Replaces one flag in the list with the server's saved copy (by name); other flags are untouched. */
export function withSaved(flags: DevFlag[], saved: DevFlag): DevFlag[] {
	return flags.map((f) => (f.name === saved.name ? saved : f));
}

/** The Audience select's value for a flag or draft: `stage:<stage>` or `group:<id>`. */
export function audienceOf(target: Pick<DevFlag, 'stage' | 'group_id'>): string {
	return target.group_id === null ? `stage:${target.stage}` : `group:${target.group_id}`;
}

/** The draft with the audience the select says. A group's flag is stored at stage `off`. */
export function withAudience(draft: FlagDraft, audience: string): FlagDraft {
	if (audience.startsWith('group:')) {
		return { ...draft, stage: 'off', group_id: audience.slice('group:'.length) };
	}
	return { ...draft, stage: audience.slice('stage:'.length) as FlagStage, group_id: null };
}

/** The flag or draft after its group was deleted: off, as the server leaves it. Others are untouched. */
export function withoutGroup<T extends Pick<DevFlag, 'stage' | 'group_id'>>(target: T, groupId: string): T {
	return target.group_id === groupId ? { ...target, stage: 'off', group_id: null } : target;
}

/** True when both lists hold the same members, in any order. */
export function sameMembers(a: string[], b: string[]): boolean {
	const inA = new Set(a);
	const inB = new Set(b);
	return inA.size === inB.size && [...inA].every((id) => inB.has(id));
}

/** Groups in name order, the way the server lists them. */
export function byName(groups: DevFlagGroup[]): DevFlagGroup[] {
	return [...groups].sort((a, b) => a.name.localeCompare(b.name));
}

/** A flag's dependencies; none for a flag this build doesn't know. */
export function dependenciesOf(flag: Flag): readonly FlagDependency[] {
	return FLAG_DEPENDENCIES[flag] ?? [];
}

/** "Requires classes_redesign off", or null for a flag without dependencies. */
export function requirementText(dependencies: readonly FlagDependency[]): string | null {
	if (dependencies.length === 0) return null;
	const parts = dependencies.map((d) =>
		d.kind === 'variant' ? `${d.flag} set to ${d.variant}` : `${d.flag} ${d.kind}`
	);
	return `Requires ${parts.join(', ')}`;
}

/** The signed-in user, as far as flags go. */
interface FlagViewer {
	id: string;
	is_dev?: boolean;
	flags?: Flag[] | null;
	flag_variants?: Record<string, string> | null;
}

/** Whether the saved flag's audience covers this user, before dependencies. */
function reaches(saved: DevFlag, user: FlagViewer, groups: DevFlagGroup[]): boolean {
	if (saved.variants.length > 0 && !saved.variants.includes(saved.variant)) return false;
	if (saved.group_id !== null) {
		return groups.some((g) => g.id === saved.group_id && g.member_ids.includes(user.id));
	}
	return saved.stage === 'all' || (saved.stage === 'dev' && user.is_dev === true);
}

/**
 * Why a flag that should reach this user is off for them ("classes_redesign is on"), or null when
 * it isn't blocked by a dependency.
 */
export function blockedReason(
	saved: DevFlag,
	user: FlagViewer | null,
	groups: DevFlagGroup[],
	dependencies: readonly FlagDependency[] = dependenciesOf(saved.name)
): string | null {
	if (!user || !reaches(saved, user, groups)) return null;
	for (const d of dependencies) {
		const on = userHasFlag(user, d.flag);
		if (d.kind === 'off' && on) return `${d.flag} is on`;
		if (d.kind === 'on' && !on) return `${d.flag} is off`;
		if (d.kind === 'variant' && userFlagVariant(user, d.flag) !== d.variant) {
			return `${d.flag} isn't set to ${d.variant}`;
		}
	}
	return null;
}
