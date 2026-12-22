import { redirect } from '@sveltejs/kit';
import { retiredRouteTarget } from '$lib/onboarding/helpers';

/** Old bookmarks to the removed onboarding steps (Next steps on Classes replaced them). */
export const load = ({ url }: { url: URL }) => redirect(307, retiredRouteTarget(url.pathname));
