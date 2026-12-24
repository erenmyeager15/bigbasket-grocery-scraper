// Synthetic network-free test transport. Registered only by run-main-fixture.
export async function resolve(specifier, context, next) {
        if (specifier === 'got-scraping' && context.parentURL?.endsWith('/dist/bigbasket.js')) {
            return { url: 'fixture:bigbasket-http', shortCircuit: true };
        }
        return next(specifier, context);
}
export async function load(url, context, next) {
        if (url === 'fixture:bigbasket-http') return {
            format: 'module', shortCircuit: true,
            source: 'export const gotScraping = options => Object.assign(globalThis.__bigbasketFixtureRequest(options), {on: () => {}, cancel: () => {}});',
        };
        return next(url, context);
}
