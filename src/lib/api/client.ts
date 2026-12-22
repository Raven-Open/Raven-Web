import {
	RELEASE_HEADER,
	getCurrentRelease,
	isClientTooOld,
	requestForcedUpdate
} from '../pwa/release.ts';

const DEFAULT_API_BASE_URL = 'http://localhost:8080';

export function getApiBaseUrl(): string {
	const raw = import.meta.env?.VITE_API_BASE_URL;
	const configured = typeof raw === 'string' && raw.trim().length > 0 ? raw.trim() : null;
	if (configured === null && import.meta.env?.PROD) {
		throw new Error('VITE_API_BASE_URL must be set for production builds.');
	}
	const base = configured ?? DEFAULT_API_BASE_URL;
	return base.replace(/\/+$/, '');
}

export interface ApiErrorPayload {
	error?: {
		code?: string;
		message?: string;
	};
	next_nonce?: string;
}

export class ApiError extends Error {
	readonly status: number;
	readonly code: string;
	readonly nextNonce: string | undefined;
	/** Seconds from a `Retry-After` header, when the server sent one (and the browser may read it). */
	readonly retryAfterSec: number | undefined;

	constructor(status: number, code: string, message: string, nextNonce?: string, retryAfterSec?: number) {
		super(message);
		this.name = 'ApiError';
		this.status = status;
		this.code = code;
		this.nextNonce = nextNonce;
		this.retryAfterSec = retryAfterSec;
	}
}

export interface RequestOptions {
	method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
	body?: unknown;
	signal?: AbortSignal;
}

export async function apiRequest<T>(path: string, options: RequestOptions = {}): Promise<T> {
	const { method = 'GET', body, signal } = options;
	const url = `${getApiBaseUrl()}${path.startsWith('/') ? path : `/${path}`}`;

	const headers: Record<string, string> = {
		Accept: 'application/json'
	};

	const release = getCurrentRelease();
	if (release !== null) headers[RELEASE_HEADER] = String(release);

	let serializedBody: string | undefined;
	if (body !== undefined) {
		headers['Content-Type'] = 'application/json';
		serializedBody = JSON.stringify(body);
	}

	let response: Response;
	try {
		response = await fetch(url, {
			method,
			headers,
			body: serializedBody,
			credentials: 'include',
			signal
		});
	} catch (err) {
		if (err instanceof DOMException && err.name === 'AbortError') {
			throw err;
		}
		throw new ApiError(0, 'network_error', 'Unable to reach the Raven server. Check your connection.');
	}

	if (response.status === 204) {
		return undefined as T;
	}

	let payload: unknown = null;
	const contentType = response.headers.get('content-type') ?? '';
	if (contentType.includes('application/json')) {
		try {
			payload = await response.json();
		} catch {
			payload = null;
		}
	}

	if (!response.ok) {
		const errPayload = (payload ?? {}) as ApiErrorPayload;
		const code = errPayload.error?.code ?? `http_${response.status}`;
		const message =
			errPayload.error?.message ??
			(response.status >= 500
				? 'Something went wrong on the server. Try again in a moment.'
				: 'Request could not be completed.');
		// The server won't serve this web release any more: update now, not at the next idle moment.
		if (isClientTooOld(response.status, code)) requestForcedUpdate();
		const retryAfter = Number(response.headers.get('retry-after'));
		const retryAfterSec = Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter : undefined;
		throw new ApiError(response.status, code, message, errPayload.next_nonce, retryAfterSec);
	}

	return payload as T;
}
