import { ApiError } from '$lib/api/client';
import { getClassroomStatus } from '$lib/api/classroom';
import { getMingaStatus } from '$lib/api/minga';
import { loadPush } from '$lib/push/subscription';
import { resumePath } from './helpers';

/** The page an unfinished onboarding continues on. A connection that can't be checked counts as not done. */
export async function onboardingResumePath(): Promise<string> {
	const check = (ask: Promise<boolean>) =>
		ask.catch((err) => {
			if (err instanceof ApiError && err.status === 401) throw err;
			return false;
		});
	const [classroom, minga, notifications] = await Promise.all([
		check(getClassroomStatus().then((c) => c.connected)),
		check(getMingaStatus().then((m) => m.connected)),
		check(loadPush().then((p) => p.state === 'on'))
	]);
	return resumePath({ classroom, minga, notifications });
}
