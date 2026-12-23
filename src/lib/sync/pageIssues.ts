/**
 * Which sync banners a page shows (FIX-PLAN #87). Paused, redeploy, offline and "Raven isn't
 * responding" banners stay on every page (TECH.md). A transient failure of one source
 * ("Google Classroom didn't sync") only matters where that source's data is on screen: Today,
 * Classes and Due show both sources, Attendance shows StudentVUE's. It stays off Me, FlexTime and
 * Settings, where it would push the barcode and the FlexTime list down. The sync control's
 * tooltip still names it. No framework imports, so `node --test` runs it directly.
 */
import type { SyncIssue, SyncIssueKind, SyncSourceId } from './status.ts';

/** Failures that clear on their own or by trying again. */
export const TRANSIENT_ISSUES: readonly SyncIssueKind[] = ['portal_down', 'rate_limited', 'sync_failed'];

/** Pages that list Classroom and StudentVUE data: Today, Classes (and class pages), Due. */
const BOTH_SOURCE_PAGES = ['/home', '/classes', '/due'];

/** Pages that show one source's data. */
const SOURCE_PAGES: Record<SyncSourceId, readonly string[]> = {
	studentvue: [...BOTH_SOURCE_PAGES, '/attendance'],
	classroom: BOTH_SOURCE_PAGES
};

function onPage(path: string, root: string): boolean {
	return path === root || path.startsWith(root + '/');
}

/** Issue kinds a connection's own page already says, so its banner would repeat it. */
function ownPageKinds(path: string): readonly SyncIssueKind[] {
	if (onPage(path, '/settings/classroom')) return ['classroom_redeploy', 'classroom_auth_failed'];
	if (onPage(path, '/settings/studentvue')) return ['wrong_password'];
	if (onPage(path, '/settings/minga')) return ['minga_login_refused'];
	return [];
}

/** Whether `path` leaves `issue`'s banner out. */
export function hidesIssue(path: string, issue: Pick<SyncIssue, 'kind' | 'source'>): boolean {
	if (ownPageKinds(path).includes(issue.kind)) return true;
	if (!TRANSIENT_ISSUES.includes(issue.kind)) return false;
	// A transient fault with no source is Raven's own (both portals failed alike): it shows everywhere.
	if (issue.source !== 'studentvue' && issue.source !== 'classroom') return false;
	return !SOURCE_PAGES[issue.source].some((p) => onPage(path, p));
}
