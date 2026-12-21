export interface BackupCodesLeaveState {
	hasCodes: boolean;
	leavingAllowed: boolean;
	willUnload: boolean;
}

export type BackupCodesLeaveAction = 'allow' | 'cancel_unload' | 'confirm_in_app';

export const UNSAVED_BACKUP_CODES_MESSAGE =
	"Your backup codes won't be shown again. Leave this page?";

/**
 * Decides how to handle a navigation away from the backup-codes screen.
 * Guards whenever one-time codes are displayed, even after "I've saved these codes" is ticked
 * (owner, 2026-12-21): only Continue (`leavingAllowed`) leaves without a prompt.
 */
export function decideBackupCodesLeave(state: BackupCodesLeaveState): BackupCodesLeaveAction {
	if (!state.hasCodes || state.leavingAllowed) {
		return 'allow';
	}
	return state.willUnload ? 'cancel_unload' : 'confirm_in_app';
}
