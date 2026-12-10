const MARGIN = 8;

/** Svelte action: nudges an absolutely positioned popover sideways so it stays on screen. */
export function keepInViewport(node: HTMLElement) {
	function place() {
		node.style.translate = '';
		const rect = node.getBoundingClientRect();
		const width = document.documentElement.clientWidth;
		let dx = Math.min(0, width - MARGIN - rect.right);
		if (rect.left + dx < MARGIN) dx = MARGIN - rect.left;
		if (dx !== 0) node.style.translate = `${dx}px 0`;
	}

	place();
	window.addEventListener('resize', place);
	return {
		destroy() {
			window.removeEventListener('resize', place);
		}
	};
}
