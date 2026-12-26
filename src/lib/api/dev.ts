import { apiRequest } from './client.ts';
import type { Flag, FlagStage } from '../generated/flags.ts';

export interface DevVersionResponse {
	server_version: string;
	git_sha: string;
	build_profile: string;
}

export function getDevVersion(): Promise<DevVersionResponse> {
	return apiRequest('/api/v1/dev/version');
}

/** One feature flag as `GET /api/v1/dev/flags` lists it. */
export interface DevFlag {
	name: Flag;
	stage: FlagStage;
	/** The user group the flag targets, or null. While set, `stage` is `off` and doesn't apply. */
	group_id: string | null;
	/** The saved variant; empty when none is chosen. */
	variant: string;
	/** The variants this flag can serve; empty for a plain on/off flag. */
	variants: string[];
	note: string;
}

/** The caller's own flags after a change, like `flags` and `flag_variants` in `/auth/me`. Older servers leave them out. */
export interface ActiveFlags {
	active_flags?: Flag[];
	active_flag_variants?: Record<string, string>;
}

/** What `PUT /api/v1/dev/flags/{name}` answers. */
export type DevFlagSaveResult = DevFlag & ActiveFlags;

/** A user group a flag can target. */
export interface DevFlagGroup {
	id: string;
	name: string;
	member_ids: string[];
}

/** One account, for the group member picker. */
export interface DevUser {
	id: string;
	email: string;
	is_dev: boolean;
}

type LaterFields = 'group_id' | 'variant' | 'variants';
/** A flag as sent: servers that predate variants or groups leave those fields out. */
type DevFlagWire = Omit<DevFlag, LaterFields> & Partial<Pick<DevFlag, LaterFields>>;

function fromWire<T extends DevFlagWire>(flag: T): T & DevFlag {
	return {
		...flag,
		group_id: flag.group_id ?? null,
		variant: flag.variant ?? '',
		variants: flag.variants ?? []
	};
}

/** Longest note the server accepts (characters). */
export const FLAG_NOTE_MAX = 500;
/** Longest group name the server accepts (characters). */
export const GROUP_NAME_MAX = 80;

/** `GET /api/v1/dev/flags`: every flag with its stage, target group, variant and note (dev accounts only, else 403). */
export async function getDevFlags(signal?: AbortSignal): Promise<DevFlag[]> {
	const res = await apiRequest<{ flags?: DevFlagWire[] }>('/api/v1/dev/flags', { signal });
	return (res.flags ?? []).map(fromWire);
}

/**
 * `PUT /api/v1/dev/flags/{name}`: sets the stage or target group, the note and the variant (left
 * out keeps the saved one, empty clears it). Returns the saved flag and the caller's own flags.
 * The server answers 404 for an unknown name, 403 for a non-dev account and 400 for an unknown
 * group or a versioned flag turned on without a variant.
 */
export async function setDevFlag(
	name: Flag,
	change: { stage: FlagStage; group_id: string | null; note: string; variant?: string }
): Promise<DevFlagSaveResult> {
	const saved = await apiRequest<DevFlagWire & ActiveFlags>(`/api/v1/dev/flags/${encodeURIComponent(name)}`, {
		method: 'PUT',
		body: { stage: change.stage, group_id: change.group_id, note: change.note, variant: change.variant }
	});
	return fromWire(saved);
}

/** `GET /api/v1/dev/flag-groups`: every user group, by name (dev accounts only, like all of these). */
export async function getDevFlagGroups(signal?: AbortSignal): Promise<DevFlagGroup[]> {
	const res = await apiRequest<{ groups?: DevFlagGroup[] }>('/api/v1/dev/flag-groups', { signal });
	return res.groups ?? [];
}

/** `POST /api/v1/dev/flag-groups`: a new group without members. 409 when the name is taken. */
export function createDevFlagGroup(name: string): Promise<DevFlagGroup> {
	return apiRequest('/api/v1/dev/flag-groups', { method: 'POST', body: { name } });
}

/** `PUT /api/v1/dev/flag-groups/{id}`: renames the group and/or replaces its members; a field left out stays. */
export function updateDevFlagGroup(
	id: string,
	change: { name?: string; member_ids?: string[] }
): Promise<{ group: DevFlagGroup } & ActiveFlags> {
	return apiRequest(`/api/v1/dev/flag-groups/${encodeURIComponent(id)}`, { method: 'PUT', body: change });
}

/** `DELETE /api/v1/dev/flag-groups/{id}`: flags that targeted the group turn off. */
export function deleteDevFlagGroup(id: string): Promise<ActiveFlags> {
	return apiRequest(`/api/v1/dev/flag-groups/${encodeURIComponent(id)}`, { method: 'DELETE' });
}

/** `GET /api/v1/dev/users`: every account, by email. */
export async function getDevUsers(signal?: AbortSignal): Promise<DevUser[]> {
	const res = await apiRequest<{ users?: DevUser[] }>('/api/v1/dev/users', { signal });
	return res.users ?? [];
}
