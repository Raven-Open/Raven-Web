/**
 * The Test chip on a due row. Pure: no `$lib` or Svelte imports, so `node --test` runs it directly.
 * Removing the label is reversible, so a tap does it at once and the toast offers Undo; only a row
 * the server isn't sure about asks, with Yes/No beside the chip.
 */

/** The bits of a test signal the chip reads. */
export interface TestChipSignal {
	modal_mode: 'not_a_test' | 'ask_is_test';
	user_vote: -1 | 1 | null;
}

/** `ask` shows "Test?" with Yes/No; `remove` is a plain "Test" that a tap takes off. */
export type TestChipMode = 'ask' | 'remove';

export function testChipMode(signal: TestChipSignal | null | undefined): TestChipMode {
	return signal?.modal_mode === 'ask_is_test' && signal.user_vote !== 1 ? 'ask' : 'remove';
}

export function testChipLabel(mode: TestChipMode): string {
	return mode === 'ask' ? 'Test?' : 'Test';
}

export function testChipAriaLabel(mode: TestChipMode, title: string): string {
	return mode === 'ask' ? `Is ${title} a test?` : `Remove Test label from ${title}`;
}

export function testVoteMessage(vote: -1 | 1): string {
	return vote === 1 ? 'Marked as a test.' : 'Removed Test label.';
}

/** What the vote needs from the Today store and the toast host. */
export interface TestVoteDeps {
	voteTest: (itemId: string, vote: -1 | 1) => Promise<void>;
	undoNotATest: (itemId: string) => Promise<void>;
	showToast: (options: { message: string; undoLabel: string; onUndo: () => void }) => number;
	dismissToast: (id?: number) => void;
}

/**
 * Records the vote right away and shows its toast with Undo. Undo waits for the vote to settle and
 * then clears it; if the vote fails the store has already rolled back, so the toast goes away.
 */
export function voteTestWithUndo(deps: TestVoteDeps, itemId: string, vote: -1 | 1): Promise<void> {
	const marked = deps.voteTest(itemId, vote);
	const toastId = deps.showToast({
		message: testVoteMessage(vote),
		undoLabel: 'Undo',
		onUndo: () => {
			void marked.then(
				() => void deps.undoNotATest(itemId).catch(() => {}),
				() => {}
			);
		}
	});
	return marked.then(undefined, () => deps.dismissToast(toastId));
}
