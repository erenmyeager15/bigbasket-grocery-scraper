import type { ActorInput, ProxyInput } from './types.js';

export interface NormalizedInput {
    keywords: string[];
    categoryUrls: string[];
    brands: string[];
    inStockOnly: boolean;
    maxResults: number;
    maxPagesPerSource: number;
    trackChanges: boolean;
    trackingStoreName: string;
    historyLimit: number;
    includeHistory: boolean;
    priceChangeThresholdPercent: number;
    priceChangeThresholdAbsolute: number;
    alertOnStockChanges: boolean;
    trackingRegion: string;
    expectedPincode: string | null;
    proxyConfiguration: ProxyInput;
}

/** One search page. Measured 2 Jan 2027: a search page returns 40 products (48 on
 * category pages), and a run that saves 1 product costs about the same as one that
 * saves 40, so a default of 1 left trial runs with almost no margin over failures. */
export const DEFAULT_MAX_RESULTS = 40;

const DEFAULT_PROXY_CONFIGURATION: ProxyInput = {
    useApifyProxy: true,
    apifyProxyGroups: ['RESIDENTIAL'],
    apifyProxyCountry: 'IN',
};

function fail(message: string, field?: string): never {
    throw new Error(field ? `Field "${field}": ${message}` : message);
}

function asStringArray(value: unknown, fieldName: string, defaultValue: string[], maxItems: number): string[] {
    if (value === undefined || value === null) return [...defaultValue];
    if (!Array.isArray(value)) fail('must be an array of strings.', fieldName);

    const result = (value as unknown[]).map((item) => {
        if (typeof item !== 'string') fail('all items must be strings.', fieldName);
        const trimmed = item.trim();
        if (!trimmed) fail('items must not be empty.', fieldName);
        return trimmed;
    });

    if (result.length > maxItems) fail(`must contain at most ${maxItems} items.`, fieldName);
    return [...new Set(result)];
}

function asIntInRange(value: unknown, fieldName: string, defaultValue: number, min: number, max: number): number {
    if (value === undefined || value === null || value === '') return defaultValue;
    const parsed = typeof value === 'string' ? Number(value) : value;
    if (!Number.isInteger(parsed)) fail('must be an integer.', fieldName);
    const numberValue = parsed as number;
    if (numberValue < min || numberValue > max) fail(`must be between ${min} and ${max}.`, fieldName);
    return numberValue;
}

function asBoolean(value: unknown, fieldName: string, defaultValue: boolean): boolean {
    if (value === undefined || value === null || value === '') return defaultValue;
    if (typeof value === 'boolean') return value;
    if (value === 'true' || value === '1' || value === 1) return true;
    if (value === 'false' || value === '0' || value === 0) return false;
    fail('must be a boolean.', fieldName);
}

export function isHttpProxyRoute(value: unknown): value is string {
    if (typeof value !== 'string' || !value || value.trim() !== value || /\s/.test(value)) return false;
    try {
        const parsed = new URL(value);
        return ['http:', 'https:'].includes(parsed.protocol) && !!parsed.hostname
            && parsed.pathname === '/' && !parsed.search && !parsed.hash;
    } catch { return false; }
}

function asProxyConfiguration(value: unknown): ProxyInput {
    // Omission is the documented default, not a fallback for invalid explicit input.
    if (value === undefined) return { ...DEFAULT_PROXY_CONFIGURATION, apifyProxyGroups: ['RESIDENTIAL'] };
    const invalid = (): never => fail('select a valid direct, managed, or custom HTTP(S) proxy mode; no fallback will be used.', 'proxyConfiguration');
    if (!value || typeof value !== 'object' || Array.isArray(value)) return invalid();
    const raw = value as Record<string, unknown>;
    if (Object.keys(raw).some(k => !['useApifyProxy', 'apifyProxyCountry', 'apifyProxyGroups', 'proxyUrls'].includes(k))) return invalid();
    if (raw.useApifyProxy !== undefined && typeof raw.useApifyProxy !== 'boolean') return invalid();
    const editorEmptyList = Array.isArray(raw.proxyUrls) && raw.proxyUrls.length === 0 && typeof raw.useApifyProxy === 'boolean';
    if (raw.proxyUrls !== undefined && !editorEmptyList) {
        if (raw.useApifyProxy === true || raw.apifyProxyCountry !== undefined || raw.apifyProxyGroups !== undefined
            || !Array.isArray(raw.proxyUrls) || !raw.proxyUrls.length || !raw.proxyUrls.every(isHttpProxyRoute)) return invalid();
        return { useApifyProxy: false, proxyUrls: [...raw.proxyUrls] };
    }
    if (raw.useApifyProxy === false) {
        if (raw.apifyProxyGroups !== undefined || raw.apifyProxyCountry !== undefined) return invalid();
        return { useApifyProxy: false };
    }
    if (raw.useApifyProxy !== true) return invalid();
    const groups = raw.apifyProxyGroups;
    const country = raw.apifyProxyCountry;
    if (groups !== undefined && (!Array.isArray(groups) || !groups.every(g => typeof g === 'string' && /^[A-Za-z0-9_]+$/.test(g)))) return invalid();
    if (country !== undefined && (typeof country !== 'string' || !/^[A-Z]{2}$/.test(country))) return invalid();
    return { useApifyProxy: true, ...(Array.isArray(groups) ? { apifyProxyGroups: [...groups] } : {}),
        ...(typeof country === 'string' ? { apifyProxyCountry: country } : {}) };
}

function asNumberInRange(value: unknown, fieldName: string, defaultValue: number, max: number): number {
    if (value === undefined || value === null || value === '') return defaultValue;
    const parsed = typeof value === 'string' ? Number(value) : value;
    if (typeof parsed !== 'number' || !Number.isFinite(parsed) || parsed < 0 || parsed > max) {
        fail(`must be a finite number between 0 and ${max}.`, fieldName);
    }
    return parsed;
}

function asTrackingRegion(value: unknown): string {
    if (value === undefined || value === null || value === '') return 'unspecified';
    if (typeof value !== 'string' || !/^[A-Za-z0-9_-]{1,63}$/.test(value)) {
        fail('must be 1-63 letters, numbers, underscores, or hyphens. This label does not select a delivery location.', 'trackingRegion');
    }
    return value.toLowerCase();
}

function asExpectedPincode(value: unknown): string | null {
    if (value === undefined || value === null || value === '') return null;
    if (typeof value !== 'string' || !/^[1-9]\d{5}$/.test(value)) fail('must be a six-digit Indian pincode string. This guard does not select a delivery location.', 'expectedPincode');
    return value;
}

function asTrackingStoreName(value: unknown): string {
    if (value === undefined || value === null || value === '') return 'bigbasket-price-history';
    if (typeof value !== 'string') fail('must be a string.', 'trackingStoreName');

    const trimmed = value.trim();
    if (!/^[A-Za-z0-9_-]{3,63}$/.test(trimmed)) {
        fail('must be 3-63 characters using only letters, numbers, underscores, or hyphens.', 'trackingStoreName');
    }
    return trimmed;
}

export function normalizeInput(raw: ActorInput = {}): NormalizedInput {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) fail('Input must be a JSON object.');

    const rawCategoryUrls = asStringArray(raw.categoryUrls, 'categoryUrls', [], 10);
    const defaultKeywords = rawCategoryUrls.length > 0 ? [] : ['milk'];
    const keywords = asStringArray(raw.keywords, 'keywords', defaultKeywords, 5);
    const categoryUrls = rawCategoryUrls;

    if (keywords.length === 0 && categoryUrls.length === 0) {
        fail('Provide at least one keyword or BigBasket category URL.');
    }

    return {
        keywords,
        categoryUrls,
        brands: asStringArray(raw.brands, 'brands', [], 20),
        inStockOnly: asBoolean(raw.inStockOnly, 'inStockOnly', true),
        maxResults: asIntInRange(raw.maxResults, 'maxResults', DEFAULT_MAX_RESULTS, 1, 1000),
        maxPagesPerSource: asIntInRange(raw.maxPagesPerSource, 'maxPagesPerSource', 1, 1, 25),
        trackChanges: asBoolean(raw.trackChanges, 'trackChanges', false),
        trackingStoreName: asTrackingStoreName(raw.trackingStoreName),
        historyLimit: asIntInRange(raw.historyLimit, 'historyLimit', 20, 1, 90),
        includeHistory: asBoolean(raw.includeHistory, 'includeHistory', false),
        priceChangeThresholdPercent: asNumberInRange(raw.priceChangeThresholdPercent, 'priceChangeThresholdPercent', 0, 1000),
        priceChangeThresholdAbsolute: asNumberInRange(raw.priceChangeThresholdAbsolute, 'priceChangeThresholdAbsolute', 0, 1_000_000),
        alertOnStockChanges: asBoolean(raw.alertOnStockChanges, 'alertOnStockChanges', true),
        trackingRegion: asTrackingRegion(raw.trackingRegion),
        expectedPincode: asExpectedPincode(raw.expectedPincode),
        proxyConfiguration: asProxyConfiguration(raw.proxyConfiguration),
    };
}
