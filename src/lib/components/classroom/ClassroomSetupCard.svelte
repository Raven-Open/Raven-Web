<script lang="ts">
	/** Shown on desktop in place of Classroom content while Classroom isn't connected, like Minga's sign-in card on the FlexTime page. */
	let {
		description = 'Raven shows your classwork, announcements and due dates from Classroom next to your grades.'
	}: { description?: string } = $props();
</script>

<section class="card stack" aria-labelledby="classroom-setup-h">
	<div>
		<h2 id="classroom-setup-h" class="type-title">Connect Google Classroom</h2>
		<p class="type-body muted intro">{description}</p>
	</div>
	<div>
		<a href="/settings/classroom" class="btn btn-primary">Set up Google Classroom</a>
	</div>
</section>

<style>
	h2 {
		margin: 0;
	}

	.intro {
		margin: 4px 0 0;
	}
</style>
