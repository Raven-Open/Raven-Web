/**
 * Web release numbers. The build version is `r<RELEASE>-<sha12>-<BUILD_ID>` (see
 * `svelte.config.js`), so `/_app/version.json` carries the release with no extra file.
 *
 * Every web PR into `main` bumps `web/RELEASE` by 1. The server refuses releases below
 * its `MIN_WEB_RELEASE` (426 `client_too_old`), and the updater forces an update once the
 * newest release is more than {@link RELEASE_WINDOW} ahead. No framework imports, so
 * `node --test` runs it directly.
 */

/** How many releases behind a build may be before the update is forced. */
export const RELEASE_WINDOW = 3;

/**
 * The `Accept` header value that tells the server which web release is calling:
 * `application/json; raven-release=<n>`. `Accept` is CORS-safelisted, so the cross-origin
 * request needs no preflight, and a server that doesn't know the parameter ignores it.
 */
export function acceptWithRelease(release: number | null): string {
	return release === null ? 'application/json' : `application/json; raven-release=${release}`;
}

/** The leading `r<number>` of a build version. Builds from before releases existed have none: 0. */
export function parseRelease(version: string | null | undefined): number {
	const match = /^r(\d+)(?:-|$)/.exec(version ?? '');
	if (!match) return 0;
	const release = Number(match[1]);
	return Number.isSafeInteger(release) ? release : 0;
}

let currentRelease: number | null = null;

/** Called once by the root layout with this build's version. */
export function setCurrentVersion(version: string): void {
	currentRelease = parseRelease(version);
}

/** This build's release, or null before {@link setCurrentVersion} has run. */
export function getCurrentRelease(): number | null {
	return currentRelease;
}

/** True for the server's answer to a release below its minimum. */
export function isClientTooOld(status: number, code: string): boolean {
	return status === 426 && code === 'client_too_old';
}

type ForcedUpdateListener = () => void;
const forcedUpdateListeners = new Set<ForcedUpdateListener>();

/** The updater listens here for the API layer's 426s. Returns the unsubscribe function. */
export function onForcedUpdateRequest(listener: ForcedUpdateListener): () => void {
	forcedUpdateListeners.add(listener);
	return () => forcedUpdateListeners.delete(listener);
}

/** The API layer calls this on a 426 `client_too_old`: the server won't serve this release. */
export function requestForcedUpdate(): void {
	for (const listener of [...forcedUpdateListeners]) listener();
}
