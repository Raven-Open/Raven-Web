/** Shell-level UI state: the sidebar, app-wide modals, breadcrumbs and PWA install. */

const SIDEBAR_KEY = 'raven-sidebar-collapsed';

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
	pairOpen = $state(false);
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
