/** Shell-level UI state: the sidebar, app-wide modals, breadcrumbs and PWA install. */

const SIDEBAR_KEY = 'raven-sidebar-collapsed';
const WIDTH_KEY = 'raven-sidebar-width';
export const SIDEBAR_MIN = 180;
export const SIDEBAR_MAX = 360;

const clampWidth = (px: number) => Math.round(Math.min(SIDEBAR_MAX, Math.max(SIDEBAR_MIN, px)));

function readWidth(): number | null {
	try {
		const px = Number(localStorage.getItem(WIDTH_KEY) || Number.NaN);
		return Number.isFinite(px) ? clampWidth(px) : null;
	} catch {
		return null;
	}
}

/** Chrome and Edge fire this when the app can be installed; it isn't in the DOM types. */
interface InstallPromptEvent extends Event {
	prompt(): Promise<void>;
}

function readFlag(key: string): boolean {
	try {
		return localStorage.getItem(key) === '1';
	} catch {
		return false;
	}
}

function isStandalone(): boolean {
	return typeof window !== 'undefined' && window.matchMedia?.('(display-mode: standalone)').matches;
}

class UiStore {
	sidebarCollapsed = $state(readFlag(SIDEBAR_KEY));
	/** The width the student dragged the sidebar to; `null` sizes it to the window. */
	sidebarWidth = $state<number | null>(readWidth());
	pairOpen = $state(false);
	/** Opens the pair modal on the next app page: set once Classroom is connected in onboarding. */
	pairNext = $state(false);
	/** Last breadcrumb on pages whose title only the page itself knows (an assignment). */
	crumbLeaf = $state<string | null>(null);
	installed = $state(isStandalone());
	installPrompt = $state<InstallPromptEvent | null>(null);

	constructor() {
		if (typeof window === 'undefined') return;
		window.addEventListener('beforeinstallprompt', (event) => {
			event.preventDefault();
			this.installPrompt = event as InstallPromptEvent;
		});
		window.addEventListener('appinstalled', () => {
			this.installed = true;
			this.installPrompt = null;
		});
	}

	setSidebarWidth(px: number | null): void {
		this.sidebarWidth = px === null ? null : clampWidth(px);
	}

	/** Called when a resize ends, not on every pixel of the drag. */
	saveSidebarWidth(): void {
		try {
			if (this.sidebarWidth === null) localStorage.removeItem(WIDTH_KEY);
			else localStorage.setItem(WIDTH_KEY, String(this.sidebarWidth));
		} catch {
			// The width just isn't remembered.
		}
	}

	toggleSidebar(): void {
		this.sidebarCollapsed = !this.sidebarCollapsed;
		try {
			localStorage.setItem(SIDEBAR_KEY, this.sidebarCollapsed ? '1' : '0');
		} catch {
			// The choice just isn't remembered.
		}
	}
}

export const uiStore = new UiStore();
