<script lang="ts">
	import type { ClassInfo } from './classInfo';

	interface Props {
		info: ClassInfo;
		id?: string;
		/** Just the details, for a host with its own toggle and surface (inline strip, dialog). */
		bare?: boolean;
	}

	let { info, id = 'class-info-panel', bare = false }: Props = $props();

	let open = $state(false);
</script>

{#snippet details()}
	<dl class="info-list">
		{#if info.teacherName || info.teacherEmailHref}
			<div class="info-row">
				<dt class="type-label term">Teacher</dt>
				<dd class="type-body-sm value">
					{#if info.teacherName}
						<span>{info.teacherName}</span>
					{/if}
					{#if info.teacherEmailHref && info.teacherEmail}
						<a class="info-link" href={info.teacherEmailHref}>
							<span>{info.teacherEmail}</span>
						</a>
					{/if}
				</dd>
			</div>
		{/if}

		{#if info.period}
			<div class="info-row">
				<dt class="type-label term">Period</dt>
				<dd class="type-body-sm value tabular-nums">{info.period}</dd>
			</div>
		{/if}

		{#if info.room}
			<div class="info-row">
				<dt class="type-label term">Room</dt>
				<dd class="type-body-sm value">{info.room}</dd>
			</div>
		{/if}

		{#if info.gradingLabel}
			<div class="info-row">
				<dt class="type-label term">Grading</dt>
				<dd class="type-body-sm value grading-val">
					<span>{info.gradingLabel}</span>
					{#if info.categories.length > 0}
						<ul class="cat-list">
							{#each info.categories as cat, i (`${cat.name}:${i}`)}
								<li class="tabular-nums">{cat.label}</li>
							{/each}
						</ul>
					{/if}
				</dd>
			</div>
		{/if}

		{#if info.classroomUrl || info.syllabusUrl}
			<div class="info-row">
				<dt class="type-label term">Links</dt>
				<dd class="type-body-sm value links-val">
					{#if info.classroomUrl}
						<a
							class="info-link external"
							href={info.classroomUrl}
							target="_blank"
							rel="noopener noreferrer"
						>
							<span>Google Classroom</span>
							<svg
								width="16"
								height="16"
								viewBox="0 0 16 16"
								fill="none"
								stroke="currentColor"
								stroke-width="2"
								stroke-linecap="round"
								stroke-linejoin="round"
								aria-hidden="true"
							>
								<path d="M6 3H3v10h10v-3" />
								<path d="M9 3h4v4" />
								<path d="M7 9l6-6" />
							</svg>
						</a>
					{/if}
					{#if info.syllabusUrl}
						<a
							class="info-link external"
							href={info.syllabusUrl}
							target="_blank"
							rel="noopener noreferrer"
						>
							<span>{info.syllabusTitle ?? 'Syllabus'}</span>
							<svg
								width="16"
								height="16"
								viewBox="0 0 16 16"
								fill="none"
								stroke="currentColor"
								stroke-width="2"
								stroke-linecap="round"
								stroke-linejoin="round"
								aria-hidden="true"
							>
								<path d="M6 3H3v10h10v-3" />
								<path d="M9 3h4v4" />
								<path d="M7 9l6-6" />
							</svg>
						</a>
					{/if}
				</dd>
			</div>
		{/if}
	</dl>
{/snippet}

{#if info.hasAnyInfo && bare}
	<div {id} class="info-bare">
		{@render details()}
	</div>
{:else if info.hasAnyInfo}
	<section class="info-wrap" aria-label="Class info">
		<button
			type="button"
			class="info-toggle"
			aria-expanded={open}
			aria-controls={id}
			onclick={() => (open = !open)}
		>
			<span class="type-body-sm toggle-label">Class info</span>
			<svg
				class="chevron"
				class:open
				width="16"
				height="16"
				viewBox="0 0 16 16"
				fill="none"
				stroke="currentColor"
				stroke-width="2"
				stroke-linecap="round"
				stroke-linejoin="round"
				aria-hidden="true"
			>
				<path d="M4 6l4 4 4-4" />
			</svg>
		</button>

		<div {id} class="info-body" hidden={!open}>
			{@render details()}
		</div>
	</section>
{/if}

<style>
	.info-wrap {
		margin-bottom: var(--space-md);
		border: 1px solid var(--color-outline-variant);
		border-radius: var(--radius-md);
		background-color: var(--color-card);
		min-width: 0;
	}

	.info-toggle {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: var(--space-sm);
		width: 100%;
		min-height: 44px;
		padding: 0 var(--space-md);
		border: none;
		border-radius: var(--radius-md);
		background: transparent;
		color: var(--color-on-surface);
		cursor: pointer;
		text-align: left;
	}

	@media (hover: hover) and (pointer: fine) {
		.info-toggle:hover {
			background-color: var(--color-surface-container-low);
		}
	}

	.info-toggle:focus-visible {
		outline: 2px solid var(--color-primary);
		outline-offset: -2px;
	}

	.toggle-label {
		font-weight: 600;
		color: var(--color-on-surface);
	}

	.chevron {
		flex-shrink: 0;
		color: var(--color-on-surface-variant);
		transition: transform var(--duration-state) var(--ease-state);
	}

	.chevron.open {
		transform: rotate(180deg);
	}

	@media (prefers-reduced-motion: reduce) {
		.chevron {
			transition: none;
		}
	}

	.info-body {
		padding: 0 var(--space-md) var(--space-compact);
		border-top: 1px solid var(--color-outline-variant);
	}

	.info-body[hidden] {
		display: none;
	}

	.info-list {
		margin: 0;
		padding-top: var(--space-compact);
		display: flex;
		flex-direction: column;
		gap: var(--space-sm);
	}

	.info-bare {
		min-width: 0;
	}

	.info-bare .info-list {
		padding-top: 0;
	}

	.info-row {
		display: grid;
		grid-template-columns: 5.5rem minmax(0, 1fr);
		gap: var(--space-sm);
		align-items: baseline;
	}

	.term {
		color: var(--color-on-surface-variant);
	}

	.value {
		margin: 0;
		color: var(--color-on-surface);
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-xs) var(--space-md);
		min-width: 0;
		overflow-wrap: anywhere;
	}

	.grading-val,
	.links-val {
		flex-direction: column;
		align-items: flex-start;
		gap: var(--space-xs);
	}

	.cat-list {
		list-style: none;
		margin: 0;
		padding: 0;
		display: flex;
		flex-direction: column;
		gap: 2px;
		color: var(--color-on-surface-variant);
	}

	.info-link {
		display: inline-flex;
		align-items: center;
		gap: var(--space-xs);
		color: var(--color-primary);
		text-decoration: none;
		min-height: 24px;
	}

	.info-link:hover {
		text-decoration: underline;
	}

	.info-link:focus-visible {
		outline: 2px solid var(--color-primary);
		outline-offset: 2px;
		border-radius: var(--radius-sm);
	}

	.info-link svg {
		flex-shrink: 0;
	}

	@media (max-width: 479px) {
		.info-row {
			grid-template-columns: minmax(0, 1fr);
			gap: 2px;
		}
	}
</style>
