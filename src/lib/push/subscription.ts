/** This browser's Web Push subscription. The service worker (`src/service-worker.ts`) shows what arrives. */
import { deletePushSubscription, getPushKey, savePushSubscription } from '$lib/api/push';
import { decodeKey, needsHomeScreen, sameKey } from './helpers';

export type PushState =
	/** The server can't send notifications, so there's nothing to offer. */
	'hidden' | 'unsupported' | 'needs-install' | 'denied' | 'off' | 'on';

async function currentSubscription(): Promise<PushSubscription | null> {
	if (!('serviceWorker' in navigator)) return null;
	const registration = await navigator.serviceWorker.getRegistration();
	return (await registration?.pushManager?.getSubscription()) ?? null;
}

async function save(subscription: PushSubscription): Promise<void> {
	const { endpoint, keys } = subscription.toJSON();
	if (!endpoint || !keys?.p256dh || !keys.auth) throw new Error('This browser gave an incomplete subscription.');
	await savePushSubscription({ endpoint, keys: { p256dh: keys.p256dh, auth: keys.auth } });
}

export async function loadPush(): Promise<{ state: PushState; publicKey: string }> {
	const publicKey = (await getPushKey()).public_key ?? '';
	const is = (state: PushState) => ({ state, publicKey });
	if (!publicKey) return is('hidden');

	const standalone =
		window.matchMedia('(display-mode: standalone)').matches ||
		(navigator as Navigator & { standalone?: boolean }).standalone === true;
	if (needsHomeScreen(navigator.userAgent, navigator.maxTouchPoints, standalone)) return is('needs-install');
	if (!('serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window)) {
		return is('unsupported');
	}
	if (Notification.permission === 'denied') return is('denied');

	try {
		const subscription = await currentSubscription();
		if (
			!subscription ||
			Notification.permission !== 'granted' ||
			!sameKey(subscription.options.applicationServerKey, decodeKey(publicKey))
		) {
			return is('off');
		}
		// The server may have dropped it, or have it under whoever used this browser last.
		await save(subscription);
		return is('on');
	} catch {
		return is('off');
	}
}

/** Must be called straight from a click: Safari only asks for permission then. */
export async function enablePush(publicKey: string): Promise<PushState> {
	const permission = await Notification.requestPermission();
	if (permission !== 'granted') return permission === 'denied' ? 'denied' : 'off';

	if (!(await navigator.serviceWorker.getRegistration())) {
		await navigator.serviceWorker.register('/service-worker.js');
	}
	const { pushManager } = await navigator.serviceWorker.ready;
	const key = decodeKey(publicKey);
	let subscription = await pushManager.getSubscription();
	if (subscription && !sameKey(subscription.options.applicationServerKey, key)) {
		await subscription.unsubscribe();
		subscription = null;
	}
	subscription ??= await pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
	await save(subscription);
	return 'on';
}

/**
 * Turns notifications off for this browser, here and on the server. Never throws, so it can't
 * block logging out: the server also drops subscriptions the push service no longer knows.
 */
export async function removePush(): Promise<void> {
	try {
		const subscription = await currentSubscription();
		if (!subscription) return;
		await subscription.unsubscribe();
		await deletePushSubscription(subscription.endpoint, AbortSignal.timeout(5000));
	} catch {
		// Nothing more to do from here.
	}
}
