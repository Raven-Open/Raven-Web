/**
 * Which sync banners a page shows (FIX-PLAN #87). Paused, redeploy and offline banners stay on
 * every page (TECH.md). A transient failure of a source ("Google Classroom didn't sync") only
 * matters where that source's data is on screen, so it stays off Me, FlexTime, Attendance and
 * Settings, where it would push the barcode and the FlexTime list down. The sync control's
 * tooltip still names it. No framework imports, so `node --test` runs it directly.
 */
import type { SyncIssueKind } from './status.ts';

/** Failures that clear on their own or by trying again. */
export const TRANSIENT_ISSUES: readonly SyncIssueKind[] = ['portal_down', 'rate_limited', 'sync_failed'];

/** Pages that list StudentVUE or Classroom data: Today, Classes (and class pages), Due. */
const SOURCE_PAGES = ['/home', '/classes', '/due'];

function onPage(path: string, root: string): boolean {
	return path === root || path.startsWith(root + '/');
}

/** Issue kinds the banner list leaves out on `path`. */
export function hiddenIssueKinds(path: string): SyncIssueKind[] {
	// A connection's own page already says what its banner would.
	if (onPage(path, '/settings/classroom')) return ['classroom_redeploy', 'classroom_auth_failed'];
	if (onPage(path, '/settings/studentvue')) return ['wrong_password'];
	if (onPage(path, '/settings/minga')) return ['minga_login_refused'];
	if (SOURCE_PAGES.some((p) => onPage(path, p))) return [];
	return [...TRANSIENT_ISSUES];
}
