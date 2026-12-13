<script lang="ts">
	import { onMount } from 'svelte';
	import { getClassroomStatus } from '$lib/api/classroom';
	import { uiStore } from '$lib/stores/ui.svelte';
	import ClassroomSetupCard from './ClassroomSetupCard.svelte';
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

{#snippet openLink()}
	{#if openUrl}
		<a href={openUrl} class="link" target="_blank" rel="noopener noreferrer">
			Open this class in Google Classroom<span class="sr-only"> (opens in a new tab)</span>
		</a>
	{/if}
{/snippet}

{#if !hasClassroomCourses && connected !== true}
	<div class="stack">
		<ClassroomSetupCard description={`Connect Google Classroom to see ${section.toLowerCase()} here.`} />
		{@render openLink()}
	</div>
{:else}
	<section class="card empty">
		<h2 class="type-title">Not linked to Classroom</h2>
		{#if hasClassroomCourses}
			<button type="button" class="btn btn-primary" onclick={() => (uiStore.pairOpen = true)}>
				Pair with Classroom
			</button>
		{:else}
			<a href="/settings/classroom" class="btn btn-secondary">Refresh in Classroom settings</a>
		{/if}
		{@render openLink()}
	</section>
{/if}
