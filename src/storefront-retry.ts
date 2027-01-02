import { fetchProductPage } from './bigbasket.js';
import type { AnonymousStorefrontSession } from './bigbasket.js';
import type { SourceDefinition } from './types.js';

export class ProductBudgetReachedError extends Error {
    constructor() { super('The spending limit cannot cover another product.'); this.name = 'ProductBudgetReachedError'; }
}

const TRANSIENT_CODES = new Set(['ETIMEDOUT', 'ESOCKETTIMEDOUT', 'ECONNRESET', 'ECONNREFUSED', 'EPIPE', 'EAI_AGAIN',
    'ENETUNREACH', 'EHOSTUNREACH', 'ERR_STREAM_PREMATURE_CLOSE', 'UND_ERR_SOCKET', 'UND_ERR_CONNECT_TIMEOUT']);

/** A timeout or dropped connection on one residential IP says nothing about the
 * storefront; the next IP usually answers (live, 2 Jan 2027: 12/12 after one
 * failure). Refusals (HTTP 403/429), access challenges, proxy login errors,
 * empty responses and location mismatches are never treated as transient. */
export function isTransientNetworkError(error: unknown): boolean {
    let current: unknown = error;
    for (let depth = 0; depth < 4 && current && typeof current === 'object'; depth += 1) {
        const item = current as { name?: unknown; code?: unknown; message?: unknown; cause?: unknown };
        const message = typeof item.message === 'string' ? item.message : '';
        if (/HTTP \d{3}|access challenge|empty response|\b407\b|Proxy Authentication|location/i.test(message)) return false;
        if (item.name === 'TimeoutError' || (typeof item.code === 'string' && TRANSIENT_CODES.has(item.code))) return true;
        current = item.cause;
    }
    return false;
}

/** One transport route per run, plus at most one fresh route after a transient
 * network error. Any other failure, or a second one, is terminal for the run. */
/** HTTP 403/429 or an access challenge: the storefront refused this route. */
export function isRefusal(error: unknown): boolean {
    const message = error instanceof Error ? error.message : '';
    return /HTTP (?:403|429)\b|access challenge/i.test(message);
}

export function createStorefrontPageLoader(options: {
    newProxyUrl: (attempt: number) => Promise<string | undefined>;
    expectedPincode?: string | null;
    fetchPage?: typeof fetchProductPage;
    canRequest?: () => boolean;
    onRetry?: () => void;
    /** Only for an Apify datacenter/automatic route: one switch to Residential India
     * after the first refusal, before any page succeeded. */
    residentialFallback?: () => Promise<string | undefined>;
    onFallback?: () => void;
}) {
    let route: Promise<string | undefined> | undefined;
    let session: AnonymousStorefrontSession | undefined;
    let stopped = false;
    let retried = false;
    let fellBack = false;
    let succeeded = false;
    const fetchPage = options.fetchPage ?? fetchProductPage;
    return async (source: SourceDefinition, page: number) => {
        if (stopped) throw new Error('The storefront request failed earlier; collection stopped.');
        for (;;) {
            if (options.canRequest && !options.canRequest()) throw new ProductBudgetReachedError();
            try {
                route ??= options.newProxyUrl(retried ? 2 : 1);
                const proxyUrl = await route;
                const result = await fetchPage(source, page, proxyUrl, { session, expectedPincode: options.expectedPincode });
                session = result.session;
                succeeded = true;
                return result;
            } catch (error) {
                if (options.residentialFallback && !fellBack && !succeeded && isRefusal(error)) {
                    fellBack = true;
                    route = options.residentialFallback();
                    session = undefined;
                    options.onFallback?.();
                    continue;
                }
                if (!retried && isTransientNetworkError(error)) {
                    retried = true;
                    route = undefined;
                    session = undefined;
                    options.onRetry?.();
                    continue;
                }
                stopped = true;
                throw error;
            }
        }
    };
}
