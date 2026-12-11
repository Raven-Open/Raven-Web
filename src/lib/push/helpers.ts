/** The server's base64url VAPID public key as bytes, the form `subscribe()` takes. */
export function decodeKey(key: string): Uint8Array<ArrayBuffer> {
	const base64 = key.replace(/-/g, '+').replace(/_/g, '/');
	const binary = atob(base64.padEnd(Math.ceil(base64.length / 4) * 4, '='));
	return Uint8Array.from(binary, (c) => c.charCodeAt(0));
}

/** Whether an existing subscription was made with this key. */
export function sameKey(used: ArrayBuffer | null, key: Uint8Array): boolean {
	if (!used) return false;
	const bytes = new Uint8Array(used);
	return bytes.length === key.length && bytes.every((b, i) => b === key[i]);
}

/** iPhone and iPad only deliver web notifications to apps added to the Home Screen. */
export function needsHomeScreen(userAgent: string, maxTouchPoints: number, standalone: boolean): boolean {
	// iPadOS calls itself a Mac, but Macs have no touch screen.
	const ios = /iPhone|iPad|iPod/.test(userAgent) || (/Macintosh/.test(userAgent) && maxTouchPoints > 1);
	return ios && !standalone;
}
