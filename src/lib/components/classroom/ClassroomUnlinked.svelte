<script lang="ts">
	import { onMount } from 'svelte';
	import { getClassroomStatus } from '$lib/api/classroom';
	import { safeHttpUrl } from './helpers';

	let {
		section,
		classroomUrl = null
	}: { section: 'Classwork' | 'Announcements'; classroomUrl?: string | null } = $props();

	/** `null` while loading (or when the status can't be read). */
	let connected = $state<boolean | null>(null);

	onMount(async () => {
		try {
			connected = (await getClassroomStatus()).connected;
		} catch {
			connected = null;
		}
	});

	const openUrl = $derived(safeHttpUrl(classroomUrl));
</script>

<section class="card empty">
	<h2 class="type-title">Classroom isn't linked to this class yet</h2>
	{#if connected === true}
		<p class="type-body muted">
			Google Classroom is connected, but this class isn't matched to a Classroom class. {section} will appear here
			once linking is available.
		</p>
	{:else}
		<p class="type-body muted">
			Connect Google Classroom to see {section.toLowerCase()} here. Your grades and attendance work without it.
		</p>
		<a href="/settings/classroom" class="btn btn-secondary">Set up Google Classroom</a>
	{/if}
	{#if openUrl}
		<a href={openUrl} class="link" target="_blank" rel="noopener noreferrer">
			Open this class in Google Classroom<span class="sr-only"> (opens in a new tab)</span>
		</a>
	{/if}
</section>
