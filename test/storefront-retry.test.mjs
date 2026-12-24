import assert from 'node:assert/strict';
import test from 'node:test';
import { createStorefrontPageLoader, ProductBudgetReachedError } from '../dist/storefront-retry.js';
import { sourceFromKeyword } from '../dist/bigbasket.js';
import { LocationContextError } from '../dist/location.js';
const milk = sourceFromKeyword('milk');
const session = proxyUrl => ({ proxyUrl, cookie: 'anonymous-fixture=ok', locationContext: null });

for (const message of ['HTTP 403', 'HTTP 429', 'Access challenge', 'Synthetic timeout']) {
    test('stops on first failure, without retries, new identities or subsequent sources: ' + message, async () => {
        let routes = 0, requests = 0;
        const load = createStorefrontPageLoader({
            newProxyUrl: async () => { routes++; return 'http://fixture.invalid'; },
            fetchPage: async () => { requests++; throw new Error(message); },
        });
        await assert.rejects(load(milk, 1), e => e.message === message);
        await assert.rejects(load(sourceFromKeyword('rice'), 1), /stopped/);
        assert.deepEqual([routes, requests], [1, 1]);
    });
}
test('after a successful page a refusal stops without reopening the chosen route', async () => {
    let routes = 0, requests = 0;
    const load = createStorefrontPageLoader({ newProxyUrl: async () => { routes++; return undefined; },
        fetchPage: async (_source, page, proxy, options) => {
            requests++;
            if (page === 2) { assert.ok(options.session); throw new LocationContextError('Context mismatch'); }
            return { products: [], numberOfPages: 3, session: session(proxy) };
        },
    });
    await load(milk, 1);
    await assert.rejects(load(milk, 2), LocationContextError);
    await assert.rejects(load(milk, 3), /stopped/);
    assert.deepEqual([routes, requests], [1, 2]);
});
test('an exhausted budget stops before route setup or any request', async () => {
    const load = createStorefrontPageLoader({ canRequest: () => false,
        newProxyUrl: async () => assert.fail('no route after budget limit'),
        fetchPage: async () => assert.fail('no request after budget limit'),
    });
    await assert.rejects(load(milk, 1), ProductBudgetReachedError);
});
