import { apiRequest } from './client';

/** Browser-reportable events. `signup_completed`, `day1_return` and `day7_return` are server-only. */
export type FunnelEventName =
	| 'first_grades_loaded'
	| 'onboarding_step_done'
	| 'onboarding_step_skipped'
	| 'next_step_done'
	| 'next_steps_dismissed'
	| 'pwa_installed'
	| 'push_prompt_shown'
	| 'push_prompt_accepted'
	| 'push_prompt_denied'
	| 'push_prompt_never';

export interface FunnelEventOptions {
	elapsedMs?: number;
	meta?: Record<string, string>;
}

/**
 * Records a first-party, privacy-respecting funnel event.
 * Fire-and-forget: errors are swallowed so reporting never disrupts the user.
 */
export function recordFunnelEvent(event: FunnelEventName, opts?: FunnelEventOptions): void {
	const body: Record<string, unknown> = { event_name: event };
	if (typeof opts?.elapsedMs === 'number' && Number.isFinite(opts.elapsedMs)) {
		body.elapsed_ms = Math.max(0, Math.round(opts.elapsedMs));
	}
	if (opts?.meta && Object.keys(opts.meta).length > 0) {
		body.meta = opts.meta;
	}
	void apiRequest<void>('/api/v1/funnel/event', { method: 'POST', body }).catch(() => {
		// Intentionally ignore funnel reporting failures.
	});
}
