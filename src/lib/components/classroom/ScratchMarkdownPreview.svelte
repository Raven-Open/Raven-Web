<script lang="ts">
	import { parseMarkdown, type Block, type Inline } from './markdown';

	interface Props {
		source: string;
		onToggleTask?: (lineIndex: number) => void;
	}

	let { source, onToggleTask }: Props = $props();

	const blocks = $derived(parseMarkdown(source));
</script>

{#snippet renderInlines(inlines: Inline[])}
	{#each inlines as node}
		{#if node.type === 'text'}
			{node.text}
		{:else if node.type === 'strong'}
			<strong>{@render renderInlines(node.inlines)}</strong>
		{:else if node.type === 'em'}
			<em>{@render renderInlines(node.inlines)}</em>
		{:else if node.type === 'del'}
			<del>{@render renderInlines(node.inlines)}</del>
		{:else if node.type === 'code'}
			<code class="md-inline-code">{node.code}</code>
		{:else if node.type === 'link'}
			<a href={node.href} target="_blank" rel="noopener noreferrer" class="md-link">
				{node.label}<span class="sr-only"> (opens in a new tab)</span>
			</a>
		{:else if node.type === 'br'}
			<br />
		{/if}
	{/each}
{/snippet}

{#snippet renderBlocks(list: Block[])}
	{#each list as block}
		{#if block.type === 'heading'}
			{#if block.level === 1}
				<h3 class="md-h1">{@render renderInlines(block.inlines)}</h3>
			{:else if block.level === 2}
				<h4 class="md-h2">{@render renderInlines(block.inlines)}</h4>
			{:else}
				<h5 class="md-h3">{@render renderInlines(block.inlines)}</h5>
			{/if}
		{:else if block.type === 'paragraph'}
			<p class="md-p">{@render renderInlines(block.inlines)}</p>
		{:else if block.type === 'list'}
			{#if block.ordered}
				<ol class="md-list md-ol">
					{#each block.items as item}
						<li>{@render renderInlines(item.inlines)}</li>
					{/each}
				</ol>
			{:else}
				<ul class="md-list md-ul" class:md-task-list={block.items.some((i) => typeof i.checked === 'boolean')}>
					{#each block.items as item}
						{#if typeof item.checked === 'boolean'}
							<li class="md-task-item">
								<label class="md-task-label">
									<input
										type="checkbox"
										checked={item.checked}
										onchange={() => {
											if (typeof item.lineIndex === 'number') onToggleTask?.(item.lineIndex);
										}}
									/>
									<span class:md-task-done={item.checked}>{@render renderInlines(item.inlines)}</span>
								</label>
							</li>
						{:else}
							<li>{@render renderInlines(item.inlines)}</li>
						{/if}
					{/each}
				</ul>
			{/if}
		{:else if block.type === 'blockquote'}
			<blockquote class="md-quote">
				{@render renderBlocks(block.blocks)}
			</blockquote>
		{:else if block.type === 'code'}
			<pre class="md-code-block"><code data-lang={block.lang || undefined}>{block.code}</code></pre>
		{:else if block.type === 'hr'}
			<hr class="md-hr" />
		{/if}
	{/each}
{/snippet}

{#if blocks.length === 0}
	<p class="type-body muted md-empty">Nothing to preview yet.</p>
{:else}
	<div class="md-preview">
		{@render renderBlocks(blocks)}
	</div>
{/if}

<style>
	.md-preview {
		min-height: 120px;
		padding: var(--space-compact) var(--space-md);
		border: 1px solid var(--color-outline-variant);
		border-radius: var(--radius-md);
		background-color: var(--color-surface-container-lowest);
		color: var(--color-on-surface);
		font-family: var(--font-sans);
		font-size: 14px;
		line-height: 1.5;
		overflow-wrap: anywhere;
	}

	:root[data-theme='dark'] .md-preview {
		background-color: var(--color-surface-container);
	}

	@media (prefers-color-scheme: dark) {
		:root:not([data-theme='light']) .md-preview {
			background-color: var(--color-surface-container);
		}
	}

	@media (max-width: 639px) {
		.md-preview {
			font-size: 16px;
		}
	}

	.md-empty {
		margin: 0;
		min-height: 120px;
		padding: var(--space-compact) var(--space-md);
		border: 1px solid var(--color-outline-variant);
		border-radius: var(--radius-md);
	}

	.md-preview > :first-child {
		margin-top: 0;
	}

	.md-preview > :last-child {
		margin-bottom: 0;
	}

	.md-h1,
	.md-h2,
	.md-h3 {
		font-family: var(--font-display);
		font-weight: 600;
		line-height: 1.25;
		margin: var(--space-md) 0 var(--space-xs);
		color: var(--color-on-surface);
	}

	.md-h1 {
		font-size: 18px;
	}

	.md-h2 {
		font-size: 16px;
	}

	.md-h3 {
		font-size: 14px;
	}

	.md-p {
		margin: 0 0 var(--space-sm);
		max-width: 65ch;
	}

	.md-list {
		margin: 0 0 var(--space-sm);
		padding-left: var(--space-lg);
		max-width: 65ch;
	}

	.md-list li + li {
		margin-top: var(--space-xs);
	}

	.md-task-list {
		list-style: none;
		padding-left: 0;
	}

	.md-task-label {
		display: inline-flex;
		align-items: flex-start;
		gap: var(--space-sm);
		cursor: pointer;
	}

	.md-task-label input[type='checkbox'] {
		margin-top: 3px;
		accent-color: var(--color-primary);
	}

	@media (max-width: 767px), (pointer: coarse) {
		.md-task-label {
			min-height: 44px;
			align-items: center;
			padding: var(--space-xs) 0;
		}

		.md-task-label input[type='checkbox'] {
			margin-top: 0;
			width: 18px;
			height: 18px;
		}
	}

	.md-task-done {
		color: var(--color-on-surface-variant);
		text-decoration: line-through;
	}

	.md-quote {
		margin: 0 0 var(--space-sm);
		padding: var(--space-xs) 0 var(--space-xs) var(--space-md);
		border-left: 3px solid var(--color-outline-variant);
		color: var(--color-on-surface-variant);
	}

	.md-quote > :last-child {
		margin-bottom: 0;
	}

	.md-inline-code {
		font-family: var(--font-mono);
		font-size: 0.9em;
		padding: 1px var(--space-xs);
		border-radius: var(--radius-sm);
		background-color: var(--color-surface-container-high);
	}

	.md-code-block {
		margin: 0 0 var(--space-sm);
		padding: var(--space-compact);
		border: 1px solid var(--color-outline-variant);
		border-radius: var(--radius-md);
		background-color: var(--color-surface-container-high);
		overflow-x: auto;
	}

	.md-code-block code {
		font-family: var(--font-mono);
		font-size: 13px;
		line-height: 1.45;
		white-space: pre;
	}

	.md-link {
		color: var(--color-primary);
		text-decoration: underline;
		text-underline-offset: 2px;
	}

	.md-hr {
		border: 0;
		border-top: 1px solid var(--color-outline-variant);
		margin: var(--space-md) 0;
	}
</style>
