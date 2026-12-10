<script lang="ts">
	import { onMount } from 'svelte';

	interface Props {
		siteKey: string | null;
		onToken: (token: string) => void;
		onExpired?: () => void;
	}

	let { siteKey, onToken, onExpired }: Props = $props();

	let containerEl = $state<HTMLDivElement | null>(null);
	let widgetId = $state<number | null>(null);
	let loadError = $state<string | null>(null);

	interface Grecaptcha {
		ready: (cb: () => void) => void;
		render: (
			el: HTMLElement,
			params: {
				sitekey: string;
				theme?: 'light' | 'dark';
				size?: 'normal' | 'compact';
				callback: (token: string) => void;
				'expired-callback': () => void;
				'error-callback': () => void;
			}
		) => number;
		reset: (id?: number) => void;
	}

	function getGrecaptcha(): Grecaptcha | undefined {
		return (window as unknown as { grecaptcha?: Grecaptcha }).grecaptcha;
	}

	export function reset(): void {
		const g = getGrecaptcha();
		if (g && widgetId !== null) {
			g.reset(widgetId);
		}
		onToken('');
	}

	function renderWidget(key: string): void {
		const g = getGrecaptcha();
		if (!g || !containerEl || widgetId !== null) return;

		const isDark =
			document.documentElement.getAttribute('data-theme') === 'dark' ||
			(!document.documentElement.hasAttribute('data-theme') &&
				window.matchMedia('(prefers-color-scheme: dark)').matches);

		g.ready(() => {
			if (!containerEl || widgetId !== null) return;
			widgetId = g.render(containerEl, {
				sitekey: key,
				theme: isDark ? 'dark' : 'light',
				size: containerEl.clientWidth < 304 ? 'compact' : 'normal',
				callback: (token: string) => onToken(token),
				'expired-callback': () => {
					onToken('');
					onExpired?.();
				},
				'error-callback': () => {
					onToken('');
					loadError = 'Verification widget failed to load. Refresh and try again.';
				}
			});
		});
	}

	onMount(() => {
		if (!siteKey) return;

		if (getGrecaptcha()) {
			renderWidget(siteKey);
			return;
		}

		const existingScript = document.querySelector<HTMLScriptElement>(
			'script[data-raven-recaptcha="true"]'
		);
		if (existingScript) {
			existingScript.addEventListener('load', () => renderWidget(siteKey), { once: true });
			return;
		}

		const script = document.createElement('script');
		script.src = 'https://www.google.com/recaptcha/api.js?render=explicit';
		script.async = true;
		script.defer = true;
		script.dataset.ravenRecaptcha = 'true';
		script.onload = () => renderWidget(siteKey);
		script.onerror = () => {
			loadError = 'Could not load verification widget. Check your connection or content blocker.';
		};
		document.head.appendChild(script);
	});
</script>

{#if siteKey}
	<div class="recaptcha-wrap">
		<div bind:this={containerEl}></div>
		{#if loadError}
			<p class="alert-error" role="alert">{loadError}</p>
		{/if}
	</div>
{:else}
	<p class="field-hint dev-note">
		Verification is off on this server (local development).
	</p>
{/if}

<style>
	.recaptcha-wrap {
		display: flex;
		flex-direction: column;
		gap: var(--space-sm);
		min-height: 78px;
	}

	.dev-note {
		padding: 10px 12px;
		border-radius: var(--radius-md);
		border: 1px dashed var(--color-outline-variant);
		background-color: var(--color-surface-container-low);
	}
</style>
