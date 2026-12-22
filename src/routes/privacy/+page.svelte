<script lang="ts">
	import { readLastUser } from '$lib/auth/lastUser';
	import AuthShell from '$lib/components/AuthShell.svelte';
	import { privacyHeaderLink } from '$lib/onboarding/helpers';
	import { authStore } from '$lib/stores/auth.svelte';

	// The device hint is enough: this public page never asks the server who is reading it.
	const signedInHere = readLastUser() !== null;
	const headerLink = $derived(privacyHeaderLink(authStore.user !== null || signedInHere));

	const SECTIONS = [
		{ id: 'what-raven-collects', label: 'What Raven collects' },
		{ id: 'how-its-protected', label: "How it's protected" },
		{ id: 'standard-and-strict-mode', label: 'Standard and strict mode' },
		{ id: 'what-other-students-see', label: 'What other students see' },
		{ id: 'services-raven-talks-to', label: 'Services Raven talks to' },
		{ id: 'google-permissions-explained', label: 'Google permissions explained' },
		{ id: 'how-long-data-is-kept', label: 'How long data is kept' },
		{ id: 'your-choices', label: 'Your choices' },
		{ id: 'contact', label: 'Contact' }
	] as const;

	const SHORT_VERSION = [
		"Your grades, attendance and school passwords are encrypted. Raven's server unlocks the passwords only in memory while syncing.",
		'We never sell your data or show ads.',
		"Raven only reads Google Classroom. It can't turn in work, email teachers or change anything.",
		'Raven signs you up for FlexTime only with the choices you set, and never replaces a class you picked yourself.',
		'Edits you make to an assignment can help classmates in the same assignment (classmate suggestions are planned, not live yet). Turn sharing off per assignment. Grades are never shared.',
		"Delete your account in Settings any time. It's gone right away."
	] as const;

	const SERVICES = [
		{
			name: 'StudentVUE',
			why: 'Sync grades, scores and attendance',
			gets: 'Your district portal login'
		},
		{
			name: 'Google Apps Script',
			why: 'Read Classroom from your own Google account',
			gets: 'Read-only Classroom access inside your account'
		},
		{
			name: 'Google reCAPTCHA',
			why: 'Stop automated sign-ups (sign-up page only)',
			gets: 'Spam check on the sign-up page'
		},
		{
			name: 'Minga',
			why: 'Check and sign up for FlexTime',
			gets: 'Your Minga login and chosen FlexTime session'
		},
		{
			name: 'Push services (Apple, Google, Mozilla)',
			why: 'Deliver grade and FlexTime alerts (never scores)',
			gets: 'Notification message and device push token'
		},
		{
			name: 'Vercel',
			why: 'Serve the web page only',
			gets: 'Static web files; your data never passes through it'
		}
	] as const;
</script>

<svelte:head>
	<title>Privacy — Raven</title>
</svelte:head>

<AuthShell maxWidth="wide" alignTop={true}>
	{#snippet headerRight()}
		<a href={headerLink.href} class="btn btn-secondary btn-sm">{headerLink.label}</a>
	{/snippet}

	<div class="privacy-page">
		<header class="page-head">
			<h1 class="type-display">Privacy</h1>
			<p class="type-body muted">
				Last updated December 2026. Raven is run by a student, not by your school, Edupoint, Google or Minga.
			</p>
		</header>

		<section class="card short-card" aria-labelledby="short-version-heading">
			<h2 id="short-version-heading" class="type-headline">The short version</h2>
			<ul class="short-grid">
				{#each SHORT_VERSION as item (item)}
					<li class="short-item">
						<svg class="check-icon" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
							<circle cx="12" cy="12" r="9.5" />
							<path d="m8.5 12.2 2.3 2.3 4.7-5" />
						</svg>
						<span class="type-body">{item}</span>
					</li>
				{/each}
			</ul>
		</section>

		<div class="privacy-body">
			<!-- Mobile collapsible TOC -->
			<details class="card toc-mobile">
				<summary class="toc-summary">
					<span class="type-label">On this page</span>
					<svg class="toc-chevron" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
						<path d="m6 9 6 6 6-6" />
					</svg>
				</summary>
				<nav aria-label="Privacy sections" class="toc-nav toc-nav-mobile">
					{#each SECTIONS as sec (sec.id)}
						<a href={`#${sec.id}`} class="toc-link">{sec.label}</a>
					{/each}
				</nav>
			</details>

			<!-- Desktop sticky TOC -->
			<aside class="toc-desktop">
				<span class="toc-heading">On this page</span>
				<nav aria-label="Privacy sections" class="toc-nav">
					{#each SECTIONS as sec (sec.id)}
						<a href={`#${sec.id}`} class="toc-link">{sec.label}</a>
					{/each}
				</nav>
			</aside>

			<div class="sections">
				<section id="what-raven-collects" class="doc-section">
					<h2 class="type-headline">What Raven collects</h2>
					<p class="type-body muted">
						Raven only stores what it needs to show your classes, grades, attendance and FlexTime schedule in one place.
					</p>
					<ul class="doc-list">
						<li>Your account email (such as student@example.edu), hashed password and backup codes.</li>
						<li>Sign-in sessions, push subscriptions (when you turn notifications on), and basic account milestones such as finishing signup or installing the app. Raven uses no third-party analytics.</li>
						<li>StudentVUE grades, assignment scores and attendance records.</li>
						<li>Your StudentVUE profile and student ID photo.</li>
						<li>Report-card GPAs.</li>
						<li>Your notifications, until 48 hours after you read them.</li>
						<li>Your Google Classroom class list and the edits you make to assignments. Coursework itself stays on Google's servers.</li>
						<li>Minga FlexTime classes, room capacities and your auto-signup preferences. FlexTime crowding counts aren't stored with your name or account ID.</li>
					</ul>
				</section>

				<section id="how-its-protected" class="doc-section">
					<h2 class="type-headline">How it's protected</h2>
					<p class="type-body">
						Your grades, attendance and school logins (StudentVUE and Minga) are encrypted before they are saved. Raven's server unlocks the logins only in memory while syncing. Everything sent between your browser and Raven uses HTTPS.
					</p>
					<p class="type-body">
						Your Raven account password is never stored in plain text, and your backup codes are stored as one-way hashes.
					</p>
					<p class="type-body">
						Your browser caches Classroom work so pages open quickly. If you check Keep me logged in, it also keeps a copy of your grades, class list, attendance, FlexTime schedule and ID card on this device for up to 7 days; otherwise they stay only until you close the tab. Logging out or switching accounts clears them.
					</p>
				</section>

				<section id="standard-and-strict-mode" class="doc-section">
					<div class="section-intro">
						<h2 class="type-headline">Standard and strict mode</h2>
						<p class="type-body muted">
							Standard mode is active today. Strict mode is planned, so you can't choose it yet.
						</p>
					</div>
					<div class="mode-grid">
						<article class="card mode-card">
							<div class="mode-head">
								<h3 class="type-title">Standard</h3>
								<span class="mode-pill mode-pill-primary">Default</span>
							</div>
							<p class="type-body-sm">
								The server can read class lists, Classroom structure and your assignment edits so reminders work. Classmate suggestions are planned.
							</p>
							<p class="type-body-sm">
								Grades, attendance and other school records stay encrypted at rest.
							</p>
						</article>

						<article class="card mode-card mode-card-dashed">
							<div class="mode-head">
								<h3 class="type-title">Strict</h3>
								<span class="coming-pill">Coming later</span>
							</div>
							<p class="type-body-sm muted">
								Keeps your class lists, Classroom structure and assignment edits encrypted on the server too.
							</p>
							<p class="type-body-sm muted">
								Built for students who want minimal server visibility and don't need shared suggestions.
							</p>
						</article>
					</div>
				</section>

				<section id="what-other-students-see" class="doc-section">
					<h2 class="type-headline">What other students see</h2>
					<p class="type-body">
						If you fix a missing due date or add a helpful note to an assignment, that edit can help classmates in the same assignment. Classmate edit suggestions are planned and aren't live yet. You can turn sharing off per assignment any time.
					</p>
					<p class="type-body">
						Your grades and attendance are never shared. Who picked which FlexTime class never leaves Raven's server; only class info (name, room, capacity) is shared.
					</p>
				</section>

				<section id="services-raven-talks-to" class="doc-section">
					<div class="section-intro">
						<h2 class="type-headline">Services Raven talks to</h2>
					</div>
					<div class="table-wrap">
						<table class="services-table">
							<thead>
								<tr>
									<th>Service</th>
									<th>Why</th>
									<th>What it gets</th>
								</tr>
							</thead>
							<tbody>
								{#each SERVICES as svc (svc.name)}
									<tr>
										<td class="svc-name">{svc.name}</td>
										<td>{svc.why}</td>
										<td>{svc.gets}</td>
									</tr>
								{/each}
							</tbody>
						</table>
					</div>
				</section>

				<section id="google-permissions-explained" class="doc-section">
					<h2 class="type-headline">Google permissions explained</h2>
					<ul class="doc-list">
						<li>
							<strong>Classroom (read-only):</strong> Lets your script read courses, announcements and assignments. It cannot turn in work, post comments or email teachers.
						</li>
						<li>
							<strong>Docs and Sheets (read-only):</strong> Included for a future school calendar feature. Raven does not edit or share your files.
						</li>
					</ul>
				</section>

				<section id="how-long-data-is-kept" class="doc-section">
					<h2 class="type-headline">How long data is kept</h2>
					<p class="type-body">
						Background sync and FlexTime auto-signup pause automatically after 15 days without opening Raven.
					</p>
					<p class="type-body">
						Deleting your account in Settings removes your data and encryption keys right away. Your Apps Script stays in your own Google account until you delete it: open Google Apps Script, select your Raven project and move it to Trash.
					</p>
				</section>

				<section id="your-choices" class="doc-section">
					<h2 class="type-headline">Your choices</h2>
					<ul class="doc-list">
						<li>Delete your account any time in Settings.</li>
						<li>Disconnect Google Classroom or remove your Apps Script.</li>
						<li>Update your StudentVUE password in Settings, or delete your account in Settings to remove everything. Disconnect Minga in Settings.</li>
						<li>Turn notifications off in Settings or on your device.</li>
						<li>Turn assignment edit sharing off per assignment.</li>
					</ul>
				</section>

				<section id="contact" class="doc-section">
					<h2 class="type-headline">Contact</h2>
					<p class="type-body">
						Questions about privacy or how Raven handles your school data? Email the student who runs Raven at
						<a href="mailto:developer@raven.chronosirius.xyz" class="link">developer@raven.chronosirius.xyz</a>
						or use the Contact link below.
					</p>
				</section>
			</div>
		</div>
	</div>
</AuthShell>

<style>
	.privacy-page {
		width: 100%;
		max-width: 960px;
		margin: 0 auto;
		display: flex;
		flex-direction: column;
		gap: var(--space-xl);
		padding-block: var(--space-sm) var(--space-lg);
	}

	.page-head {
		display: flex;
		flex-direction: column;
		gap: var(--space-sm);
		max-width: 680px;
	}

	.page-head p {
		margin: 0;
	}

	.muted {
		color: var(--color-on-surface-variant);
	}

	.short-card {
		display: flex;
		flex-direction: column;
		gap: var(--space-md);
	}

	.short-grid {
		list-style: none;
		margin: 0;
		padding: 0;
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		gap: var(--space-md);
	}

	@media (min-width: 768px) {
		.short-grid {
			grid-template-columns: repeat(2, minmax(0, 1fr));
		}
	}

	.short-item {
		display: flex;
		align-items: flex-start;
		gap: var(--space-sm);
	}

	.check-icon {
		flex-shrink: 0;
		margin-top: 2px;
		color: var(--color-primary);
	}

	.privacy-body {
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		gap: var(--space-xl);
		align-items: start;
	}

	@media (min-width: 768px) {
		.privacy-body {
			grid-template-columns: 220px minmax(0, 1fr);
		}
	}

	.toc-mobile {
		padding: 10px 14px;
	}

	.toc-summary {
		display: flex;
		align-items: center;
		justify-content: space-between;
		cursor: pointer;
		list-style: none;
	}

	.toc-summary::-webkit-details-marker {
		display: none;
	}

	.toc-chevron {
		color: var(--color-on-surface-variant);
		transition: transform var(--duration-state) var(--ease-state);
	}

	.toc-mobile[open] .toc-chevron {
		transform: rotate(180deg);
	}

	@media (prefers-reduced-motion: reduce) {
		.toc-chevron {
			transition: none;
		}
	}

	.toc-nav-mobile {
		padding-top: var(--space-sm);
		margin-top: var(--space-sm);
		border-top: 1px solid var(--color-outline-variant);
	}

	.toc-desktop {
		display: none;
	}

	@media (min-width: 768px) {
		.toc-mobile {
			display: none;
		}

		.toc-desktop {
			display: flex;
			flex-direction: column;
			gap: var(--space-sm);
			position: sticky;
			top: var(--space-lg);
			border-left: 1px solid var(--color-outline-variant);
			padding-left: var(--space-md);
		}
	}

	.toc-heading {
		font-size: 12px;
		font-weight: 600;
		color: var(--color-on-surface-variant);
	}

	.toc-nav {
		display: flex;
		flex-direction: column;
		gap: 4px;
	}

	.toc-link {
		font-size: 13px;
		line-height: 19px;
		color: var(--color-on-surface-variant);
		text-decoration: none;
		padding: 4px 0;
		transition: color var(--duration-state) var(--ease-state);
	}

	.toc-link:hover {
		color: var(--color-on-surface);
	}

	.sections {
		display: flex;
		flex-direction: column;
		gap: var(--space-section);
		max-width: 65ch;
	}

	.doc-section {
		display: flex;
		flex-direction: column;
		gap: var(--space-sm);
		scroll-margin-top: var(--space-lg);
	}

	.doc-section p {
		margin: 0;
	}

	.section-intro {
		display: flex;
		flex-direction: column;
		gap: 4px;
	}

	.doc-list {
		margin: 0;
		padding-left: 20px;
		display: flex;
		flex-direction: column;
		gap: 6px;
		color: var(--color-on-surface);
		font-size: 14px;
		line-height: 21px;
	}

	.doc-list strong {
		color: var(--color-on-surface);
		font-weight: 600;
	}

	.mode-grid {
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		gap: var(--space-md);
	}

	@media (min-width: 640px) {
		.mode-grid {
			grid-template-columns: repeat(2, minmax(0, 1fr));
		}
	}

	.mode-card {
		padding: var(--space-md);
		display: flex;
		flex-direction: column;
		gap: var(--space-sm);
	}

	.mode-card p {
		margin: 0;
	}

	.mode-card-dashed {
		border-style: dashed;
	}

	.mode-head {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: var(--space-sm);
	}

	.mode-pill {
		display: inline-flex;
		align-items: center;
		padding: 2px 8px;
		border-radius: var(--radius-full);
		font-size: 11px;
		font-weight: 600;
		line-height: 16px;
	}

	.mode-pill-primary {
		background-color: var(--color-primary);
		color: var(--color-on-primary);
	}

	.table-wrap {
		border: 1px solid var(--color-outline-variant);
		border-radius: var(--radius-md);
		background-color: var(--color-card);
		overflow: hidden;
	}

	.services-table {
		width: 100%;
		border-collapse: collapse;
		text-align: left;
	}

	.services-table thead {
		display: none;
	}

	.services-table tr {
		display: flex;
		flex-direction: column;
		gap: 2px;
		padding: 12px var(--space-md);
	}

	.services-table tbody tr + tr {
		border-top: 1px solid var(--color-outline-variant);
	}

	.services-table td {
		padding: 0;
		font-size: 13px;
		line-height: 19px;
		color: var(--color-on-surface-variant);
	}

	.services-table td.svc-name {
		font-weight: 600;
		color: var(--color-on-surface);
	}

	@media (min-width: 640px) {
		.services-table thead {
			display: table-header-group;
		}

		.services-table tr {
			display: table-row;
			padding: 0;
		}

		.services-table th {
			padding: 10px var(--space-md);
			font-size: 12px;
			font-weight: 600;
			color: var(--color-on-surface);
			background-color: var(--color-surface-container-low);
			border-bottom: 1px solid var(--color-outline-variant);
		}

		.services-table td {
			display: table-cell;
			padding: 10px var(--space-md);
			vertical-align: top;
		}
	}
</style>
