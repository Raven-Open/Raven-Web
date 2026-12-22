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
	note: string;
}

/** Longest note the server accepts (characters). */
export const FLAG_NOTE_MAX = 500;

/** `GET /api/v1/dev/flags`: every flag with its stage and note (dev accounts only, else 403). */
export async function getDevFlags(signal?: AbortSignal): Promise<DevFlag[]> {
	const res = await apiRequest<{ flags?: DevFlag[] }>('/api/v1/dev/flags', { signal });
	return res.flags ?? [];
}

/**
 * `PUT /api/v1/dev/flags/{name}`: sets the stage and the note. Returns the saved flag.
 * The server answers 404 for an unknown name and 403 for a non-dev account.
 */
export function setDevFlag(name: Flag, change: { stage: FlagStage; note: string }): Promise<DevFlag> {
	return apiRequest<DevFlag>(`/api/v1/dev/flags/${encodeURIComponent(name)}`, {
		method: 'PUT',
		body: { stage: change.stage, note: change.note }
	});
}
