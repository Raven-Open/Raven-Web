<script lang="ts">
	import Modal from './Modal.svelte';

	interface Props {
		onClose: () => void;
	}

	let { onClose }: Props = $props();

	interface ShortcutItem {
		keys: string[];
		label: string;
	}

	const shortcuts: ShortcutItem[] = [
		{ keys: ['/'], label: 'Focus search' },
		{ keys: ['g', 't'], label: 'Today' },
		{ keys: ['g', 'c'], label: 'Classes' },
		{ keys: ['g', 'd'], label: 'Due' },
		{ keys: ['g', 'f'], label: 'FlexTime' },
		{ keys: ['g', 'a'], label: 'Attendance' },
		{ keys: ['g', 'm'], label: 'Me' },
		{ keys: ['g', 's'], label: 'Settings' },
		{ keys: ['s'], label: 'Sync now' },
		{ keys: ['?'], label: 'Show shortcuts' }
	];
</script>

<Modal title="Keyboard shortcuts" width="narrow" {onClose}>
	<ul class="shortcut-list">
		{#each shortcuts as item (item.label)}
			<li class="shortcut-row">
				<span class="shortcut-label type-body">{item.label}</span>
				<span class="shortcut-keys" aria-label={item.keys.join(' then ')}>
					{#each item.keys as key, i (i)}
						{#if i > 0}<span class="key-sep" aria-hidden="true">then</span>{/if}
						<kbd class="keycap">{key}</kbd>
					{/each}
				</span>
			</li>
		{/each}
	</ul>
</Modal>

<style>
	.shortcut-list {
		list-style: none;
		margin: 0;
		padding: 0;
	}

	.shortcut-row {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: var(--space-md);
		padding: var(--space-sm) 0;
		border-bottom: 1px solid var(--color-outline-variant);
	}

	.shortcut-row:last-child {
		border-bottom: none;
	}

	.shortcut-label {
		color: var(--color-on-surface);
	}

	.shortcut-keys {
		display: inline-flex;
		align-items: center;
		gap: var(--space-xs);
		flex-shrink: 0;
	}

	.key-sep {
		font-size: 12px;
		color: var(--color-on-surface-variant);
	}

	.keycap {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		min-width: 1.5rem;
		height: 1.5rem;
		padding: 0 var(--space-xs);
		font-family: var(--font-sans);
		font-size: 12px;
		font-weight: 500;
		line-height: 1;
		color: var(--color-on-surface);
		background-color: var(--color-surface);
		border: 1px solid var(--color-outline-variant);
		border-radius: var(--radius-sm);
	}
</style>
