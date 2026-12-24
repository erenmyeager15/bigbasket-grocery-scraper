import { fetchProductPage } from './bigbasket.js';
import type { AnonymousStorefrontSession } from './bigbasket.js';
import type { SourceDefinition } from './types.js';

export class ProductBudgetReachedError extends Error {
    constructor() { super('The spending limit cannot cover another product.'); this.name = 'ProductBudgetReachedError'; }
}

/** One transport route per run. Any source failure is terminal, even if called again. */
export function createStorefrontPageLoader(options: {
    newProxyUrl: () => Promise<string | undefined>;
    expectedPincode?: string | null;
    fetchPage?: typeof fetchProductPage;
    canRequest?: () => boolean;
}) {
    let route: Promise<string | undefined> | undefined;
    let session: AnonymousStorefrontSession | undefined;
    let stopped = false;
    const fetchPage = options.fetchPage ?? fetchProductPage;
    return async (source: SourceDefinition, page: number) => {
        if (stopped) throw new Error('The storefront request failed earlier; collection stopped.');
        if (options.canRequest && !options.canRequest()) throw new ProductBudgetReachedError();
        try {
            route ??= options.newProxyUrl();
            const proxyUrl = await route;
            const result = await fetchPage(source, page, proxyUrl, { session, expectedPincode: options.expectedPincode });
            session = result.session;
            return result;
        } catch (error) {
            stopped = true;
            throw error;
        }
    };
}
