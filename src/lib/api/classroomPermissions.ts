/**
 * The permission names in the server's `classroom_missing_permissions` message
 * ("...is missing permissions: A, B. Open the script, ..."). Empty when it doesn't say which.
 */
export function missingPermissionNames(message: string): string[] {
	const match = /missing permissions:\s*(.+?)\.\s+Open the script/i.exec(message);
	if (!match) return [];
	return match[1]
		.split(',')
		.map((name) => name.trim())
		.filter(Boolean);
}
