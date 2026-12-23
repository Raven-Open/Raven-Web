import { apiRequest } from './client';

/** Maximum scratchpad size in UTF-8 bytes (matches the server's 16 KB limit). */
export const SCRATCH_MAX_BYTES = 16 * 1024;

/** A student's private per-assignment scratchpad note. */
export interface ScratchDto {
	body: string;
	updated_at: string;
}

export interface ScratchResponse {
	scratch: ScratchDto | null;
}

const enc = encodeURIComponent;

export function getScratch(courseId: string, workId: string, signal?: AbortSignal): Promise<ScratchResponse> {
	return apiRequest<ScratchResponse>(`/api/v1/scratch/${enc(courseId)}/${enc(workId)}`, { signal });
}

export function saveScratch(courseId: string, workId: string, body: string): Promise<ScratchResponse> {
	return apiRequest<ScratchResponse>(`/api/v1/scratch/${enc(courseId)}/${enc(workId)}`, {
		method: 'PUT',
		body: { body }
	});
}

export function deleteScratch(courseId: string, workId: string): Promise<void> {
	return apiRequest<void>(`/api/v1/scratch/${enc(courseId)}/${enc(workId)}`, { method: 'DELETE' });
}
