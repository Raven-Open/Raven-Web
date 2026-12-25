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

/** Pen colors the canvas accepts; resolved to concrete light/dark values in the UI. */
export type CanvasColor = 'ink' | 'accent' | 'muted' | 'red' | 'blue' | 'green';

/** One pen stroke: color, width and a flat `[x0, y0, x1, y1, …]` point list. */
export interface CanvasStroke {
	c: CanvasColor;
	w: number;
	p: number[];
}

/** A student's private per-assignment sketch (matches the server's canvas contract). */
export interface CanvasData {
	v: 1;
	w: number;
	h: number;
	s: CanvasStroke[];
}

export interface ScratchCanvasDto {
	data: CanvasData;
	updated_at: string;
}

export interface ScratchCanvasResponse {
	canvas: ScratchCanvasDto | null;
}

export function getScratchCanvas(
	courseId: string,
	workId: string,
	signal?: AbortSignal
): Promise<ScratchCanvasResponse> {
	return apiRequest<ScratchCanvasResponse>(`/api/v1/scratch/${enc(courseId)}/${enc(workId)}/canvas`, {
		signal
	});
}

export function saveScratchCanvas(
	courseId: string,
	workId: string,
	data: CanvasData | null
): Promise<ScratchCanvasResponse> {
	return apiRequest<ScratchCanvasResponse>(`/api/v1/scratch/${enc(courseId)}/${enc(workId)}/canvas`, {
		method: 'PUT',
		body: { data }
	});
}

export function deleteScratchCanvas(courseId: string, workId: string): Promise<void> {
	return apiRequest<void>(`/api/v1/scratch/${enc(courseId)}/${enc(workId)}/canvas`, {
		method: 'DELETE'
	});
}
