import { redirect } from '@sveltejs/kit';
import { retiredRouteTarget } from '$lib/onboarding/helpers';

/** Raven doesn't send email yet, so this page would wait for one that never comes. Remove this to bring it back. */
export const load = ({ url }: { url: URL }) => redirect(307, retiredRouteTarget(url.pathname));
