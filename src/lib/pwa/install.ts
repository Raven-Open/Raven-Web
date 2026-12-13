/**
 * Which way this browser installs Raven, and the steps to show for it. Pure (no DOM, no Svelte) so
 * `node --test` can run it; `InstallHelp.svelte` reads the environment and passes it in.
 */

export type InstallPlatform =
	/** Raven already runs as an installed app. */
	| 'standalone'
	/** iPhone and iPad Safari: Share, then Add to Home Screen. Push needs this too. */
	| 'ios-safari'
	/** Chrome, Firefox or Edge on iPhone and iPad: open in Safari first. */
	| 'ios-other'
	/** Safari on a Mac: File, then Add to Dock. */
	| 'mac-safari'
	/** Chrome, Edge or Android: the browser handed over a real install prompt. */
	| 'chromium-prompt'
	/** Chrome, Edge or Android without a prompt (yet): the browser menu. */
	| 'chromium-manual'
	/** Anything else, such as Firefox on a computer. */
	| 'other';

export interface InstallEnv {
	userAgent: string;
	maxTouchPoints: number;
	/** `display-mode: standalone`, or iOS's `navigator.standalone`. */
	standalone: boolean;
	/** The browser fired `beforeinstallprompt` and the event is still unused. */
	canPrompt: boolean;
}

/** Browsers on iPhone and iPad that aren't Safari. They all run WebKit and can't install web apps like Safari does. */
const IOS_OTHER = /CriOS|FxiOS|EdgiOS|OPiOS|OPT\/|GSA\/|DuckDuckGo|Brave/;

export function detectInstallPlatform(env: InstallEnv): InstallPlatform {
	const ua = env.userAgent;
	if (env.standalone) return 'standalone';

	// iPadOS calls itself a Mac, but Macs have no touch screen.
	const ios = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && env.maxTouchPoints > 1);
	if (ios) return IOS_OTHER.test(ua) ? 'ios-other' : 'ios-safari';

	const chromium = /Chrome|Chromium|Edg\/|OPR\//.test(ua);
	if (chromium) return env.canPrompt ? 'chromium-prompt' : 'chromium-manual';

	if (/Macintosh/.test(ua) && /Safari\//.test(ua) && !/Firefox/.test(ua)) return 'mac-safari';

	// Firefox on Android installs from its menu; on a computer it doesn't install web apps.
	if (/Android/.test(ua)) return 'chromium-manual';
	return 'other';
}

export interface InstallGuide {
	/** One sentence naming what to do here. */
	lead: string;
	steps: string[];
	/** Extra fact that matters on this platform. */
	note: string | null;
}

const IOS_PUSH_NOTE = 'Notifications on iPhone and iPad only work when Raven is opened from the Home Screen.';

export function installGuide(platform: InstallPlatform): InstallGuide {
	switch (platform) {
		case 'standalone':
			return { lead: 'Raven is installed on this device.', steps: [], note: null };
		case 'ios-safari':
			return {
				lead: 'Add Raven to your Home Screen from Safari.',
				steps: [
					'Tap Share in Safari’s toolbar.',
					'Scroll down and tap Add to Home Screen.',
					'Tap Add, then open Raven from your Home Screen.'
				],
				note: IOS_PUSH_NOTE
			};
		case 'ios-other':
			return {
				lead: 'Only Safari can add Raven to the Home Screen on iPhone and iPad.',
				steps: [
					'Open this page in Safari.',
					'Tap Share, then Add to Home Screen.',
					'Tap Add, then open Raven from your Home Screen.'
				],
				note: IOS_PUSH_NOTE
			};
		case 'mac-safari':
			return {
				lead: 'Add Raven to your Dock from Safari.',
				steps: ['In the menu bar, choose File, then Add to Dock.', 'Select Add.'],
				note: null
			};
		case 'chromium-prompt':
			return {
				lead: 'Your browser can install Raven now.',
				steps: ['Select Install Raven, then confirm in your browser’s dialog.'],
				note: null
			};
		case 'chromium-manual':
			return {
				lead: 'Install Raven from your browser’s menu.',
				steps: [
					'Open the browser menu.',
					'Choose Install Raven, Install app or Add to Home screen.',
					'Confirm in the dialog.'
				],
				note: null
			};
		case 'other':
			return {
				lead: 'This browser can’t install Raven.',
				steps: ['Open Raven in Chrome, Edge or Safari to install it.'],
				note: null
			};
	}
}
