import { apiRequest } from './client';

/** One official GPA entry reported by StudentVUE's report card (`PXP2_ReportCard.aspx`). */
export interface OfficialGpa {
	title: string;
	gpa: string;
	gpa_date?: string | null;
	period_name?: string | null;
}

/** Response from `GET /api/v1/gpa`. Raven never computes its own GPA. */
export interface GpaResponse {
	gpas: OfficialGpa[];
	available: boolean;
}

/**
 * Fetches official report-card GPAs from StudentVUE.
 * Returns `{ gpas: [], available: false }` when StudentVUE isn't connected or unreachable.
 */
export function getOfficialGpa(signal?: AbortSignal): Promise<GpaResponse> {
	return apiRequest<GpaResponse>('/api/v1/gpa', { signal });
}
