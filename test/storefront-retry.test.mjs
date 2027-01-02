import assert from 'node:assert/strict';
import test from 'node:test';
import { createStorefrontPageLoader, isTransientNetworkError, ProductBudgetReachedError } from '../dist/storefront-retry.js';
import { sourceFromKeyword } from '../dist/bigbasket.js';
import { LocationContextError } from '../dist/location.js';
const milk = sourceFromKeyword('milk');
const session = proxyUrl => ({ proxyUrl, cookie: 'anonymous-fixture=ok', locationContext: null });

test('one transient network error gets one fresh route; a second one stops the run', async () => {
    const timeout = () => Object.assign(new Error('Timeout awaiting socket'), { name: 'TimeoutError', code: 'ETIMEDOUT' });
    let routes = [], requests = 0, retries = 0;
    const load = createStorefrontPageLoader({
        newProxyUrl: async attempt => { routes.push(attempt); return 'http://fixture.invalid/' + attempt; },
        onRetry: () => { retries++; },
        fetchPage: async (_source, _page, proxy, options) => {
            requests++;
            if (requests === 1) throw timeout();
            assert.equal(options.session, undefined, 'the fresh route starts a fresh session');
            return { products: [], numberOfPages: 2, session: session(proxy) };
        },
    });
    await load(milk, 1);
    assert.deepEqual([routes, requests, retries], [[1, 2], 2, 1]);
    const twice = createStorefrontPageLoader({ newProxyUrl: async () => 'http://fixture.invalid', fetchPage: async () => { throw timeout(); } });
    await assert.rejects(twice(milk, 1), /Timeout/);
    await assert.rejects(twice(milk, 2), /stopped/);
});
test('an Apify datacenter refusal switches once to the Residential route; a later refusal still stops', async () => {
    const used = [];
    let fallbacks = 0;
    const load = createStorefrontPageLoader({
        newProxyUrl: async () => 'http://datacenter.invalid',
        residentialFallback: async () => 'http://residential.invalid',
        onFallback: () => { fallbacks++; },
        fetchPage: async (_source, _page, proxy, options) => {
            used.push(proxy);
            if (proxy === 'http://datacenter.invalid') throw new Error('BigBasket listing API returned HTTP 403; collection stopped.');
            assert.equal(options.session, undefined);
            return { products: [], numberOfPages: 3, session: session(proxy) };
        },
    });
    await load(milk, 1);
    assert.deepEqual([used, fallbacks], [['http://datacenter.invalid', 'http://residential.invalid'], 1]);
    // Without the option (Residential, custom URLs, proxy off) a refusal stops at once.
    let calls = 0;
    const strict = createStorefrontPageLoader({ newProxyUrl: async () => 'http://residential.invalid',
        fetchPage: async () => { calls++; throw new Error('BigBasket landing page returned HTTP 403; collection stopped.'); } });
    await assert.rejects(strict(milk, 1), /HTTP 403/);
    assert.equal(calls, 1);
    // After a page succeeded, a refusal is not evaded by switching routes.
    let n = 0;
    const late = createStorefrontPageLoader({ newProxyUrl: async () => 'http://datacenter.invalid', residentialFallback: async () => assert.fail('no late fallback'),
        fetchPage: async (_s, _p, proxy) => { if (++n === 2) throw new Error('BigBasket listing API returned HTTP 403; collection stopped.'); return { products: [], numberOfPages: 3, session: session(proxy) }; } });
    await late(milk, 1);
    await assert.rejects(late(milk, 2), /HTTP 403/);
});
test('refusals, challenges and proxy login errors are never retried', async () => {
    for (const error of [new Error('BigBasket landing page returned HTTP 403; collection stopped.'),
        Object.assign(new Error('BigBasket listing API returned HTTP 429; collection stopped.'), { code: 'ETIMEDOUT' }),
        new Error('BigBasket landing page returned an access challenge; collection stopped.'),
        Object.assign(new Error('Proxy responded with 407 Proxy Authentication Required'), { code: 'ECONNRESET' })]) {
        assert.equal(isTransientNetworkError(error), false, error.message);
    }
    assert.equal(isTransientNetworkError(Object.assign(new Error('read'), { code: 'ECONNRESET' })), true);
    assert.equal(isTransientNetworkError(new Error('wrapper', { cause: Object.assign(new Error('x'), { name: 'TimeoutError' }) })), true);
});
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
