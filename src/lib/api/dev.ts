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
	/** The saved variant; empty when none is chosen. */
	variant: string;
	/** The variants this flag can serve; empty for a plain on/off flag. */
	variants: string[];
	note: string;
}

/** A flag as sent: servers that predate variants leave both fields out. */
type DevFlagWire = Omit<DevFlag, 'variant' | 'variants'> & Partial<Pick<DevFlag, 'variant' | 'variants'>>;

function fromWire(flag: DevFlagWire): DevFlag {
	return { ...flag, variant: flag.variant ?? '', variants: flag.variants ?? [] };
}

/** Longest note the server accepts (characters). */
export const FLAG_NOTE_MAX = 500;

/** `GET /api/v1/dev/flags`: every flag with its stage, variant and note (dev accounts only, else 403). */
export async function getDevFlags(signal?: AbortSignal): Promise<DevFlag[]> {
	const res = await apiRequest<{ flags?: DevFlagWire[] }>('/api/v1/dev/flags', { signal });
	return (res.flags ?? []).map(fromWire);
}

/**
 * `PUT /api/v1/dev/flags/{name}`: sets the stage, the note and the variant (left out keeps the
 * saved one, empty clears it). Returns the saved flag. The server answers 404 for an unknown
 * name, 403 for a non-dev account and 400 for a versioned flag turned on without a variant.
 */
export async function setDevFlag(
	name: Flag,
	change: { stage: FlagStage; note: string; variant?: string }
): Promise<DevFlag> {
	const saved = await apiRequest<DevFlagWire>(`/api/v1/dev/flags/${encodeURIComponent(name)}`, {
		method: 'PUT',
		body: { stage: change.stage, note: change.note, variant: change.variant }
	});
	return fromWire(saved);
}
