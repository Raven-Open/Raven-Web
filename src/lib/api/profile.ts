import { apiRequest } from './client';

/** `GET /api/v1/studentvue/profile` response (photo and ID card metadata). */
export interface StudentProfileResponse {
	available: boolean;
	name: string | null;
	student_id: string | null;
	school: string | null;
	grade: string | null;
	photo_data_url: string | null;
}

export function getStudentProfile(
	refresh = false,
	signal?: AbortSignal
): Promise<StudentProfileResponse> {
	const query = refresh ? '?refresh=1' : '';
	return apiRequest<StudentProfileResponse>(`/api/v1/studentvue/profile${query}`, { signal });
}
