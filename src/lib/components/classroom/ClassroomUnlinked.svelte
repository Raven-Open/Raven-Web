<script lang="ts">
	import { onMount } from 'svelte';
	import { getClassroomStatus } from '$lib/api/classroom';
	import { uiStore } from '$lib/stores/ui.svelte';
	import { safeHttpUrl } from './helpers';

	let {
		section,
		classroomUrl = null,
		hasClassroomCourses = false
	}: {
		section: 'Classwork' | 'Announcements';
		classroomUrl?: string | null;
		/** Classroom is already connected; this class just isn't paired yet. */
		hasClassroomCourses?: boolean;
	} = $props();

	/** `null` while loading (or when the status can't be read). */
	let connected = $state<boolean | null>(null);

	onMount(async () => {
		if (hasClassroomCourses) return;
		try {
			connected = (await getClassroomStatus()).connected;
		} catch {
			connected = null;
		}
	});

	const openUrl = $derived(safeHttpUrl(classroomUrl));
</script>

<section class="card empty">
	<h2 class="type-title">Not linked to Classroom</h2>
	{#if hasClassroomCourses}
		<button type="button" class="btn btn-primary" onclick={() => (uiStore.pairOpen = true)}>
			Pair with Classroom
		</button>
	{:else if connected === true}
		<a href="/settings/classroom" class="btn btn-secondary">Refresh in Classroom settings</a>
	{:else}
		<p class="type-body muted desktop-only">Connect Google Classroom to see {section.toLowerCase()} here.</p>
		<a href="/settings/classroom" class="btn btn-secondary desktop-only">Set up Google Classroom</a>
		<p class="type-body muted mobile-only">Set up Google Classroom on a computer to see {section.toLowerCase()} here.</p>
		<button type="button" class="btn btn-secondary mobile-only" disabled>Set up Google Classroom</button>
	{/if}
	{#if openUrl}
		<a href={openUrl} class="link" target="_blank" rel="noopener noreferrer">
			Open this class in Google Classroom<span class="sr-only"> (opens in a new tab)</span>
		</a>
	{/if}
</section>

<style>
	.desktop-only {
		display: none;
	}

	@media (min-width: 768px) {
		.desktop-only {
			display: inline-flex;
		}

		p.desktop-only {
			display: block;
		}

		.mobile-only {
			display: none;
		}
	}
</style>
