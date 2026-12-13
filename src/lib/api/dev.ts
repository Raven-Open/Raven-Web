import { apiRequest } from './client';

export interface DevVersionResponse {
	server_version: string;
	git_sha: string;
	build_profile: string;
}

export function getDevVersion(): Promise<DevVersionResponse> {
	return apiRequest('/api/v1/dev/version');
}
