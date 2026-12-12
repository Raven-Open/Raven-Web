/**
 * Maps the current app pathname to a one-sentence notification prompt reason.
 * Keeps copy concise and tailored to what that page notifies about.
 */
export function notificationPromptContext(pathname: string): string | null {
	const path = pathname.replace(/\/+$/, '') || '/';
	// Settings has its own on/off control.
	if (path.startsWith('/settings')) return null;
	if (path === '/classes') {
		return 'Turn on notifications for new assignments, announcements, and grade changes.';
	}
	if (path.startsWith('/classes/')) {
		return 'Turn on notifications for changes to this class.';
	}
	if (path.startsWith('/attendance')) {
		return 'Turn on notifications for attendance changes.';
	}
	if (path.startsWith('/flextime')) {
		return 'Turn on notifications so Raven can tell you when a sign-up fails.';
	}
	return 'Turn on notifications so Raven can keep you updated.';
}
