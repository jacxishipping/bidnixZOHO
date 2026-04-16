require('dotenv').config();
const fs = require('fs');
const path = require('path');
const puppeteer = require('puppeteer-extra');
const StealthPlugin = require('puppeteer-extra-plugin-stealth');

puppeteer.use(StealthPlugin());

const SESSION_COOKIES_PATH = path.resolve(process.cwd(), 'session-cookies.json');
const SESSION_TTL_MS = 24 * 60 * 60 * 1000;
const ERROR_SCREENSHOT_PREFIX = 'error-copart';
const DEFAULT_USER_AGENT = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/121.0.0.0 Safari/537.36';
const LOGIN_SUCCESS_SELECTOR = 'button[data-uname="userMenuDropdown"]';
const DEFAULT_USERNAME_SELECTORS = ['input#username', 'input[name="username"]', 'input[type="email"]', 'input[autocomplete="username"]'];
const DEFAULT_PASSWORD_SELECTORS = ['input#password', 'input[name="password"]', 'input[type="password"]', 'input[autocomplete="current-password"]'];
const DEFAULT_LOGIN_BUTTON_SELECTORS = ['button[data-uname="loginSigninmemberbutton"]', 'button[type="submit"]', 'input[type="submit"]'];
const DEFAULT_COOKIE_BUTTON_SELECTORS = ['button#onetrust-accept-btn-handler', 'button[aria-label="Accept"]', 'button[mode="primary"]'];
const FALLBACK_BROWSER_PATHS = [
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
    'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
    'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
];
const COPART_PAGE_TARGETS = [
    { key: 'my-bids', label: 'My Bids', url: 'https://www.copart.com/myBids' },
    { key: 'lots-won', label: 'Lots Won', url: 'https://www.copart.com/lotsWon' },
    { key: 'todays-auctions', label: "Today's Auctions", url: 'https://www.copart.com/todaysAuction' },
];

const randomDelay = (min, max) => new Promise((resolve) => setTimeout(resolve, Math.floor(Math.random() * (max - min + 1)) + min));

function normalizeExtractedData(value) {
    return String(value).replace(/\s+/g, ' ').trim();
}

function requireEnv(name) {
    const value = process.env[name];
    if (!value || !value.trim()) {
        throw new Error(`Missing required environment variable: ${name}`);
    }

    return value.trim();
}

function getOptionalEnv(name, fallback = '') {
    const value = process.env[name];
    return value && value.trim() ? value.trim() : fallback;
}

function parseBooleanEnv(name, fallback = false) {
    const value = process.env[name];
    if (!value) {
        return fallback;
    }

    return ['1', 'true', 'yes', 'on'].includes(value.trim().toLowerCase());
}

function parseSelectorListEnv(name, fallbackSelectors) {
    const rawValue = getOptionalEnv(name);
    if (!rawValue) {
        return fallbackSelectors;
    }

    const parsedSelectors = rawValue
        .split('||')
        .map((value) => value.trim())
        .filter(Boolean);

    return parsedSelectors.length > 0 ? parsedSelectors : fallbackSelectors;
}

function loadSessionCookies() {
    if (!fs.existsSync(SESSION_COOKIES_PATH)) {
        return [];
    }

    try {
        const parsed = JSON.parse(fs.readFileSync(SESSION_COOKIES_PATH, 'utf8'));

        if (Array.isArray(parsed)) {
            console.log('🍪 Found legacy cookie file format. Reusing cookies this run and upgrading on next save.');
            return parsed;
        }

        const savedAt = typeof parsed?.savedAt === 'string' ? Date.parse(parsed.savedAt) : NaN;
        const cookies = Array.isArray(parsed?.cookies) ? parsed.cookies : [];

        if (!Number.isFinite(savedAt) || cookies.length === 0) {
            console.warn('⚠️ Saved session cookie file is invalid. Ignoring cached session.');
            return [];
        }

        const ageMs = Date.now() - savedAt;
        if (ageMs > SESSION_TTL_MS) {
            console.log('⌛ Saved session cookies are older than 24 hours. Deleting expired cache.');
            fs.unlinkSync(SESSION_COOKIES_PATH);
            return [];
        }

        const remainingHours = Math.max(0, ((SESSION_TTL_MS - ageMs) / (60 * 60 * 1000)).toFixed(1));
        console.log(`🍪 Reusing saved session cookies. Time remaining: ${remainingHours} hours.`);
        return cookies;
    } catch {
        console.warn('⚠️ Unable to parse saved session cookies. Ignoring cached session.');
        return [];
    }
}

function saveSessionCookies(cookies) {
    const payload = {
        savedAt: new Date().toISOString(),
        expiresAt: new Date(Date.now() + SESSION_TTL_MS).toISOString(),
        cookies,
    };

    fs.writeFileSync(SESSION_COOKIES_PATH, JSON.stringify(payload, null, 2), 'utf8');
}

function resolveBrowserExecutablePath() {
    const configuredPath = getOptionalEnv('SCRAPER_EXECUTABLE_PATH');
    if (configuredPath) {
        return configuredPath;
    }

    return FALLBACK_BROWSER_PATHS.find((candidatePath) => fs.existsSync(candidatePath));
}

async function safeGoto(page, url, options) {
    try {
        return await page.goto(url, options);
    } catch (error) {
        if (error instanceof Error && error.message.includes('ERR_NAME_NOT_RESOLVED')) {
            throw new Error(`Unable to resolve host for ${url}. Check DNS, internet access, or whether the site is reachable from this machine.`);
        }

        throw error;
    }
}

async function safeCaptureScreenshot(page, filePath) {
    if (!page || page.isClosed()) {
        console.log('📸 Screenshot skipped because the page is already closed.');
        return;
    }

    try {
        await page.screenshot({ path: filePath, fullPage: true });
        console.log(`📸 Error screenshot saved to ${filePath}`);
    } catch (error) {
        const message = error instanceof Error ? error.message : 'Unknown screenshot error';
        console.log(`📸 Screenshot skipped: ${message}`);
    }
}

async function logPageDiagnostics(page) {
    if (!page || page.isClosed()) {
        console.log('📄 Page diagnostics unavailable because the page is already closed.');
        return;
    }

    try {
        const pageUrl = page.url();
        const title = await page.title().catch(() => 'Unavailable');
        console.log(`📄 Current URL: ${pageUrl}`);
        console.log(`📄 Current title: ${title}`);
    } catch {
        console.log('📄 Unable to read current page diagnostics.');
    }
}

async function isLoggedIn(page, selector) {
    return (await page.$(selector)) !== null;
}

function normalizeUrlForComparison(value) {
    try {
        const url = new URL(value);
        url.hash = '';
        return url.toString().replace(/\/$/, '');
    } catch {
        return value.replace(/\/$/, '');
    }
}

async function hasAnyMatchingSelector(page, selectors) {
    for (const selector of selectors) {
        if (await page.$(selector)) {
            return true;
        }
    }

    return false;
}

async function hasReachedAuthenticatedState(page, options) {
    const { loginSuccessSelector, loginUrl, dashboardUrl, usernameSelectors, passwordSelectors } = options;

    if (await isLoggedIn(page, loginSuccessSelector)) {
        return true;
    }

    const currentUrl = normalizeUrlForComparison(page.url());
    const normalizedLoginUrl = normalizeUrlForComparison(loginUrl);
    const normalizedDashboardUrl = normalizeUrlForComparison(dashboardUrl);

    if (currentUrl === normalizedDashboardUrl || currentUrl.startsWith(`${normalizedDashboardUrl}/`)) {
        return true;
    }

    if (currentUrl !== normalizedLoginUrl && !currentUrl.includes('/login')) {
        const loginFieldsStillVisible = await hasAnyMatchingSelector(page, [...usernameSelectors, ...passwordSelectors]);
        if (!loginFieldsStillVisible) {
            return true;
        }
    }

    return false;
}

async function waitForPostLoginState(page, loginSuccessSelector) {
    try {
        await Promise.race([
            page.waitForNavigation({ waitUntil: 'networkidle2', timeout: 30000 }),
            page.waitForSelector(loginSuccessSelector, { timeout: 30000 }),
        ]);
    } catch {
        return;
    }
}

async function findFirstVisibleSelector(page, selectors, timeout = 5000) {
    for (const selector of selectors) {
        try {
            await page.waitForSelector(selector, { visible: true, timeout });
            return selector;
        } catch {
            continue;
        }
    }

    throw new Error(`None of the selectors matched: ${selectors.join(' | ')}`);
}

async function simulateHumanTyping(page, selector, text) {
    if (typeof text !== 'string' || text.length === 0) {
        throw new Error(`Cannot type empty text into selector: ${selector}`);
    }

    await page.waitForSelector(selector, { visible: true });
    await page.click(selector);
    for (let i = 0; i < text.length; i++) {
        await page.type(selector, text[i], { delay: Math.floor(Math.random() * (150 - 50 + 1)) + 50 });
    }
}

async function extractDashboardSnapshot(page, selectors) {
    return page.evaluate((selectorList) => {
        const normalize = (value) => String(value ?? '').replace(/\s+/g, ' ').trim();
        const selectorHits = selectorList
            .map((selector) => ({
                selector,
                value: normalize(document.querySelector(selector)?.textContent),
            }))
            .filter((entry) => entry.value)
            .slice(0, 3);
        const anchors = Array.from(document.querySelectorAll('a')).map((anchor) => ({
            text: normalize(anchor.textContent),
            href: normalize(anchor.href),
            aria: normalize(anchor.getAttribute('aria-label')).toLowerCase(),
        }));
        const headings = Array.from(document.querySelectorAll('h1, h2, h3, [role="heading"]')).map((node) => normalize(node.textContent)).filter(Boolean);
        const bodyText = normalize(document.body.innerText).toLowerCase();
        const greeting = headings.find((heading) => heading.startsWith('Hi,')) || null;
        const hasFeature = (patterns) =>
            anchors.some((anchor) => patterns.some((pattern) => anchor.text.toLowerCase().includes(pattern) || anchor.href.toLowerCase().includes(pattern) || anchor.aria.includes(pattern)))
            || patterns.some((pattern) => bodyText.includes(pattern));
        const findUrl = (patterns) => {
            const matches = anchors.filter((anchor) => patterns.some((pattern) => anchor.text.toLowerCase().includes(pattern) || anchor.href.toLowerCase().includes(pattern) || anchor.aria.includes(pattern)));
            const directMatch = matches.find((anchor) => Boolean(anchor.href));
            return directMatch?.href || matches[0]?.href || null;
        };
        const featureChecks = [
            { key: 'dashboard', label: 'Dashboard', patterns: ['/dashboard', 'dashboard'] },
            { key: 'vehicle-search', label: 'Vehicle Search', patterns: ['vehicle finder', 'search vehicles', '/vehiclefinder'] },
            { key: 'auctions', label: 'Auctions', patterns: ['today\'s auctions', 'auction calendar', 'join auctions', '/todaysauction', '/auctioncalendar', '/auctiondashboard'] },
            { key: 'bids', label: 'Bids', patterns: ['my bids', 'bid status', '/mybids'] },
            { key: 'lots', label: 'Lots', patterns: ['lots won', 'lots lost', 'driver\'s seat', '/lotswon', '/lotslost', '/driverseat/mylots'] },
            { key: 'watchlist', label: 'Watchlist', patterns: ['watchlist', '/watchlist'] },
            { key: 'saved-searches', label: 'Saved Searches', patterns: ['saved searches', '/savedsearch'] },
            { key: 'payments', label: 'Payments', patterns: ['payments due', 'payment history', '/member-payments'] },
        ];
        const modules = featureChecks.map((feature) => ({
            key: feature.key,
            label: feature.label,
            available: hasFeature(feature.patterns),
            url: findUrl(feature.patterns),
        }));
        const dashboardCounters = anchors
            .filter((anchor) => /\b(open items|outbid|winning|won|lost|today|tomorrow|this week|later)\b/i.test(anchor.text) && /\([^)]*\)/.test(anchor.text))
            .slice(0, 8)
            .map((anchor) => {
                const match = anchor.text.match(/^(.*?)\s*\((.*?)\)$/);
                return {
                    label: normalize(match?.[1] ?? anchor.text),
                    value: normalize(match?.[2] ?? ''),
                    url: anchor.href || null,
                };
            });
        const visibleSections = headings.filter((heading) => ['Finances', 'Auctions', 'To do list', 'Recommended for you', 'Bids', 'Watchlist'].includes(heading)).slice(0, 6);
        const summaryParts = [];
        if (greeting) summaryParts.push(greeting);
        if (selectorHits.length > 0) summaryParts.push(`Key metrics: ${selectorHits.map((entry) => `${entry.selector}=${entry.value}`).join(', ')}`);
        const enabledFeatures = modules.filter((module) => module.available).map((module) => module.label.toLowerCase());
        if (enabledFeatures.length > 0) summaryParts.push(`Access confirmed: ${enabledFeatures.join(', ')}`);
        if (dashboardCounters.length > 0) summaryParts.push(`Dashboard stats: ${dashboardCounters.map((counter) => `${counter.label} (${counter.value})`).join(', ')}`);
        if (visibleSections.length > 0) summaryParts.push(`Visible sections: ${visibleSections.join(', ')}`);
        return {
            summary: summaryParts.length > 0 ? summaryParts.join(' | ') : 'Authenticated dashboard loaded, but no known auction, lot, bid, or search modules were detected.',
            greeting,
            selectorHits,
            modules,
            dashboardCounters,
            visibleSections,
        };
    }, selectors);
}

async function extractPageSnapshots(page, pageTargets) {
    const snapshots = [];

    for (const target of pageTargets) {
        await safeGoto(page, target.url, { waitUntil: 'networkidle2', timeout: 60000 });
        await randomDelay(1500, 2500);

        const snapshot = await page.evaluate((pageTarget) => {
            const normalize = (value) => String(value ?? '').replace(/\s+/g, ' ').trim();
            const tableCandidates = Array.from(document.querySelectorAll('table')).map((table) => {
                const headers = Array.from(table.querySelectorAll('th')).map((th) => normalize(th.textContent)).filter(Boolean);
                const rowElements = Array.from(table.querySelectorAll('tr')).filter((tr) => tr.querySelectorAll('td').length > 0);
                const rows = rowElements.map((tr) => {
                    const cells = Array.from(tr.querySelectorAll('td')).map((td) => normalize(td.textContent));
                    const rowLinks = Array.from(tr.querySelectorAll('a')).map((anchor) => anchor.href).filter(Boolean);
                    const rowImages = Array.from(tr.querySelectorAll('img'))
                        .map((image) => image.getAttribute('src') || image.getAttribute('data-src') || '')
                        .map((value) => normalize(value))
                        .filter(Boolean);
                    const values = {};
                    cells.forEach((cell, index) => {
                        const header = headers[index] || `Column ${index + 1}`;
                        values[header] = cell;
                    });
                    return { values, primaryUrl: rowLinks[0] || null, imageUrl: rowImages[0] || null };
                });
                return { headers, rows };
            });
            const bestTable = tableCandidates.sort((left, right) => {
                if (right.rows.length !== left.rows.length) return right.rows.length - left.rows.length;
                return right.headers.length - left.headers.length;
            })[0];
            const bodyText = normalize(document.body.innerText);
            const showingMatch = bodyText.match(/Showing\s+(\d+)\s+to\s+(\d+)\s+of\s+(\d+)\s+entries/i);
            const emptyMessage = bodyText.includes('There are no auctions available at this time.') ? 'There are no auctions available at this time.' : null;
            return {
                key: pageTarget.key,
                label: pageTarget.label,
                url: location.href,
                headers: bestTable?.headers ?? [],
                rows: (bestTable?.rows ?? []).slice(0, 5),
                rowCount: showingMatch ? Number(showingMatch[3]) : (bestTable?.rows?.length ?? 0),
                emptyMessage,
            };
        }, target);

        snapshots.push(snapshot);
    }

    return snapshots;
}

function parseLotNumber(value) {
    if (!value) {
        return null;
    }

    const match = String(value).match(/(\d{6,})/);
    return match?.[1] ?? null;
}

function buildCopartLotUrl(lotNumber) {
    return `https://www.copart.com/lot/${lotNumber}`;
}

function normalizeCopartRow(pageKey, row) {
    const values = row.values;

    if (pageKey === 'my-bids') {
        return {
            lotNumber: parseLotNumber(values['Lot #']),
            sourceUrl: row.primaryUrl,
            imageUrl: row.imageUrl ?? null,
        };
    }

    if (pageKey === 'lots-won') {
        return {
            lotNumber: parseLotNumber(values['Lot #']),
            sourceUrl: row.primaryUrl,
            imageUrl: row.imageUrl ?? null,
        };
    }

    return {};
}

function normalizePageSnapshots(pageSnapshots) {
    return pageSnapshots.map((snapshot) => ({
        ...snapshot,
        rows: snapshot.rows.map((row) => ({
            ...row,
            normalized: normalizeCopartRow(snapshot.key, row),
        })),
    }));
}

async function enrichPageSnapshotsWithLotDetails(page, pageSnapshots) {
    const lotTargets = Array.from(new Map(
        pageSnapshots
            .flatMap((snapshot) => snapshot.rows)
            .map((row) => {
                const lotNumber = row.normalized?.lotNumber;
                if (!lotNumber) {
                    return null;
                }

                return [lotNumber, { lotNumber, sourceUrl: buildCopartLotUrl(lotNumber) }];
            })
            .filter(Boolean)
    ).values());

    const detailsByLotNumber = new Map();

    for (const target of lotTargets) {
        try {
            await safeGoto(page, target.sourceUrl, { waitUntil: 'domcontentloaded', timeout: 60000 });
            await randomDelay(1200, 2200);

            const detail = await page.evaluate((lotNumber) => {
                const normalize = (value) => String(value ?? '').replace(/\s+/g, ' ').trim();
                const isLikelyPhotoUrl = (value) => {
                    const normalizedValue = value.toLowerCase();

                    if (!normalizedValue || normalizedValue.endsWith('.svg')) {
                        return false;
                    }

                    if (normalizedValue.includes('/images/lot-details/')) {
                        return false;
                    }

                    return normalizedValue.includes('copart')
                        && (normalizedValue.includes('/lpp/') || normalizedValue.includes('/lotimages/') || /\.(jpg|jpeg|png|webp)(\?|$)/i.test(normalizedValue));
                };
                const isMeaningfulHighlight = (value) => {
                    const normalizedValue = value.toLowerCase();

                    if (!value || value.length < 3 || value.length > 80) {
                        return false;
                    }

                    if (normalizedValue.includes('{{') || normalizedValue.includes('app.label') || normalizedValue.includes('locale.messages')) {
                        return false;
                    }

                    return !['help center', 'watchlist', 'remove'].includes(normalizedValue);
                };
                const toAbsoluteUrl = (value) => {
                    if (!value) {
                        return null;
                    }

                    try {
                        return new URL(value, location.href).toString();
                    } catch {
                        return value;
                    }
                };

                const candidateImages = Array.from(document.querySelectorAll('img'))
                    .flatMap((image) => {
                        const src = image.getAttribute('src');
                        const dataSrc = image.getAttribute('data-src');
                        const dataLazy = image.getAttribute('data-lazy');
                        const dataZoom = image.getAttribute('data-zoom-image');
                        const srcSet = image.getAttribute('srcset');
                        const srcSetEntries = srcSet
                            ? srcSet.split(',').map((entry) => entry.trim().split(' ')[0]).filter(Boolean)
                            : [];

                        return [src, dataSrc, dataLazy, dataZoom, ...srcSetEntries]
                            .map((value) => normalize(value))
                            .filter(Boolean)
                            .map((value) => toAbsoluteUrl(value));
                    })
                    .filter(Boolean)
                    .filter((value) => isLikelyPhotoUrl(value));

                const extractUrlMatches = (value) => {
                    const decoded = value
                        .replace(/\\u002F/g, '/')
                        .replace(/\\\//g, '/');
                    return decoded.match(/https?:\/\/[^"'\s]+?(?:lotimages|\/lpp\/)[^"'\s]+?\.(?:jpg|jpeg|png|webp)(?:\?[^"'\s]*)?/gi) || [];
                };

                const scriptImages = Array.from(document.scripts)
                    .flatMap((script) => extractUrlMatches(script.textContent || ''))
                    .map((value) => normalize(value))
                    .filter(Boolean)
                    .map((value) => toAbsoluteUrl(value))
                    .filter(Boolean)
                    .filter((value) => isLikelyPhotoUrl(value));

                const metaImages = [
                    document.querySelector('meta[property="og:image"]')?.getAttribute('content'),
                    document.querySelector('meta[name="twitter:image"]')?.getAttribute('content'),
                ]
                    .map((value) => normalize(value))
                    .filter(Boolean)
                    .map((value) => toAbsoluteUrl(value))
                    .filter(Boolean)
                    .filter((value) => isLikelyPhotoUrl(value));

                const backgroundImages = Array.from(document.querySelectorAll('[style*="background-image"]'))
                    .map((node) => node.getAttribute('style') ?? '')
                    .map((style) => style.match(/url\(["']?(.*?)["']?\)/)?.[1] ?? '')
                    .map((value) => normalize(value))
                    .filter(Boolean)
                    .map((value) => toAbsoluteUrl(value))
                    .filter(Boolean)
                    .filter((value) => isLikelyPhotoUrl(value));

                const attributeImages = Array.from(document.querySelectorAll('*'))
                    .flatMap((node) => node.getAttributeNames().map((name) => node.getAttribute(name)))
                    .map((value) => normalize(value))
                    .filter(Boolean)
                    .flatMap((value) => value.includes('http') ? [value] : extractUrlMatches(value))
                    .map((value) => normalize(value))
                    .filter(Boolean)
                    .map((value) => toAbsoluteUrl(value))
                    .filter(Boolean)
                    .filter((value) => isLikelyPhotoUrl(value));

                const htmlImages = extractUrlMatches(document.documentElement.innerHTML)
                    .map((value) => normalize(value))
                    .filter(Boolean)
                    .map((value) => toAbsoluteUrl(value))
                    .filter(Boolean)
                    .filter((value) => isLikelyPhotoUrl(value));

                const imageUrls = Array.from(new Set([...candidateImages, ...metaImages, ...backgroundImages, ...scriptImages, ...attributeImages, ...htmlImages])).slice(0, 24);
                const titleCandidates = [
                    normalize(document.querySelector('h1')?.textContent),
                    normalize(document.querySelector('meta[property="og:title"]')?.getAttribute('content')),
                    normalize(document.title),
                ].filter(Boolean);
                const title = titleCandidates.find((value) => !value.startsWith('Online Car Auctions')) || null;
                const bodyLines = Array.from(new Set(document.body.innerText.split('\n').map((line) => normalize(line)).filter(Boolean)));
                const sellerIndex = bodyLines.findIndex((line) => /^seller$/i.test(line) || /^seller:/i.test(line));
                const sellerName = sellerIndex >= 0
                    ? bodyLines.slice(sellerIndex + 1).find((line) => line && !/^seller$/i.test(line) && !/^lot #/i.test(line)) ?? null
                    : null;

                const knownHighlights = [
                    'Run and Drive',
                    'Engine Starts',
                    'Keys Available',
                    'Enhanced Vehicles',
                    'Pure Sale Item',
                    'Buy It Now',
                    'No License Required',
                    'Offsite Sale',
                    'Rental Vehicle',
                    'Fleet/Lease',
                    'Salvage Title',
                    'Clean Title',
                    'Bill of Sale',
                    'Repo',
                ];

                const selectorHighlights = Array.from(document.querySelectorAll('[class*="highlight"], [class*="badge"], [class*="chip"], [class*="flag"], [data-uname*="highlight"]'))
                    .map((node) => normalize(node.textContent))
                    .filter((value) => isMeaningfulHighlight(value));
                const keywordHighlights = knownHighlights.filter((highlight) =>
                    bodyLines.some((line) => line.toLowerCase().includes(highlight.toLowerCase()))
                );

                return {
                    lotNumber,
                    sourceUrl: location.href,
                    imageUrl: imageUrls[0] || null,
                    imageUrls,
                    sellerName,
                    saleTitle: title,
                    sellerHighlights: Array.from(new Set([...selectorHighlights, ...keywordHighlights])).filter((value) => isMeaningfulHighlight(value)).slice(0, 8),
                };
            }, target.lotNumber);

            detailsByLotNumber.set(target.lotNumber, detail);
        } catch {
            continue;
        }
    }

    return pageSnapshots.map((snapshot) => ({
        ...snapshot,
        rows: snapshot.rows.map((row) => {
            const lotNumber = row.normalized?.lotNumber;
            if (!lotNumber) {
                return row;
            }

            const detail = detailsByLotNumber.get(lotNumber);
            if (!detail) {
                return row;
            }

            const fallbackSaleTitleParts = [row.normalized?.year, row.normalized?.make, row.normalized?.model]
                .filter((value) => value !== null && value !== undefined && String(value).trim().length > 0)
                .map((value) => String(value).trim());
            const fallbackSaleTitleMeta = [row.normalized?.auctionDate, row.normalized?.location]
                .filter((value) => typeof value === 'string' && value.trim().length > 0)
                .map((value) => {
                    const trimmed = value.trim();
                    const parsed = new Date(trimmed);

                    return Number.isNaN(parsed.getTime())
                        ? trimmed
                        : parsed.toLocaleDateString('en-US', { month: 'short', day: '2-digit', year: 'numeric' });
                });
            const fallbackSaleTitle = fallbackSaleTitleParts.length === 0 && fallbackSaleTitleMeta.length === 0
                ? null
                : fallbackSaleTitleMeta.length === 0
                    ? fallbackSaleTitleParts.join(' ')
                    : fallbackSaleTitleParts.length === 0
                        ? `${fallbackSaleTitleMeta.join(' | ')} | Copart`
                        : `${fallbackSaleTitleParts.join(' ')} | ${fallbackSaleTitleMeta.join(' | ')} | Copart`;

            return {
                ...row,
                primaryUrl: detail.sourceUrl ?? row.primaryUrl,
                imageUrl: detail.imageUrl ?? row.imageUrl ?? null,
                normalized: {
                    ...(row.normalized ?? {}),
                    sourceUrl: detail.sourceUrl ?? row.primaryUrl,
                    imageUrl: detail.imageUrl ?? row.imageUrl ?? null,
                    imageUrls: detail.imageUrls.length > 0
                        ? detail.imageUrls
                        : [detail.imageUrl ?? row.imageUrl ?? row.normalized?.imageUrl].filter(Boolean),
                    sellerName: detail.sellerName,
                    saleTitle: detail.saleTitle ?? fallbackSaleTitle,
                    sellerHighlights: detail.sellerHighlights,
                },
            };
        }),
    }));
}

(async () => {
    console.log('🚀 Starting Stealth Browser for Copart...');

    const targetLoginUrl = requireEnv('TARGET_LOGIN_URL');
    const dashboardUrl = requireEnv('DASHBOARD_URL');
    const accountEmail = requireEnv('ACCOUNT_EMAIL');
    const accountPassword = requireEnv('ACCOUNT_PASSWORD');
    const extractionSelectors = parseSelectorListEnv('SCRAPER_EXTRACTION_SELECTOR', ['.amount-due-class-placeholder']);
    const userAgent = getOptionalEnv('SCRAPER_USER_AGENT', DEFAULT_USER_AGENT);
    const usernameSelectors = parseSelectorListEnv('SCRAPER_USERNAME_SELECTOR', DEFAULT_USERNAME_SELECTORS);
    const passwordSelectors = parseSelectorListEnv('SCRAPER_PASSWORD_SELECTOR', DEFAULT_PASSWORD_SELECTORS);
    const loginButtonSelectors = parseSelectorListEnv('SCRAPER_LOGIN_BUTTON_SELECTOR', DEFAULT_LOGIN_BUTTON_SELECTORS);
    const cookieButtonSelectors = parseSelectorListEnv('SCRAPER_COOKIE_BUTTON_SELECTOR', DEFAULT_COOKIE_BUTTON_SELECTORS);
    const headless = parseBooleanEnv('SCRAPER_HEADLESS', false);
    const executablePath = resolveBrowserExecutablePath();

    const viewportWidth = Math.floor(Math.random() * (1920 - 1366 + 1)) + 1366;
    const viewportHeight = Math.floor(Math.random() * (1080 - 768 + 1)) + 768;

    console.log('🌐 Network mode: direct connection');
    console.log(`🧭 Browser executable: ${executablePath || 'Puppeteer-managed browser'}`);

    let browser;

    try {
        browser = await puppeteer.launch({
            headless,
            ...(executablePath ? { executablePath } : {}),
            args: [
                '--no-sandbox',
                '--disable-setuid-sandbox',
                `--window-size=${viewportWidth},${viewportHeight}`
            ]
        });
    } catch (error) {
        if (error instanceof Error && error.message.includes('Could not find Chrome')) {
            throw new Error('No supported browser executable was found. Set SCRAPER_EXECUTABLE_PATH or install a compatible Chrome/Edge browser.');
        }

        throw error;
    }

    const page = await browser.newPage();
    await page.setViewport({ width: viewportWidth, height: viewportHeight });

    await page.setUserAgent(userAgent);

    try {
        let requiresLogin = true;

        // --- SESSION RESUMPTION LOGIC ---
        const savedCookies = loadSessionCookies();
        if (savedCookies.length > 0) {
            console.log('🍪 Found existing Copart session cookies. Loading...');
            await page.setCookie(...savedCookies);
            
            console.log(`🌐 Navigating directly to: ${dashboardUrl}`);
            await safeGoto(page, dashboardUrl, { waitUntil: 'networkidle2', timeout: 60000 });
            
            const loggedIn = await hasReachedAuthenticatedState(page, {
                loginSuccessSelector: LOGIN_SUCCESS_SELECTOR,
                loginUrl: targetLoginUrl,
                dashboardUrl,
                usernameSelectors,
                passwordSelectors,
            });
            
            if (loggedIn) {
                console.log('✅ Copart Session is valid! Bypassing login.');
                requiresLogin = false;
            } else {
                console.log('⚠️ Session expired. Proceeding to manual login.');
            }
        }

        // --- COPART LOGIN LOGIC ---
        if (requiresLogin) {
            console.log(`🌐 Navigating to Copart Login: ${targetLoginUrl}...`);
            await safeGoto(page, targetLoginUrl, { waitUntil: 'networkidle2', timeout: 60000 });

            // Accept cookies pop-up if it exists (very common on Copart)
            try {
                const cookieButtonSelector = await findFirstVisibleSelector(page, cookieButtonSelectors, 1500).catch(() => null);
                if (cookieButtonSelector) {
                    console.log('🍪 Accepting Copart cookie policy...');
                    await page.click(cookieButtonSelector);
                    await randomDelay(500, 1000);
                }
            } catch { /* Ignore if it doesn't appear */ }

            console.log('⌨️  Entering credentials...');
            const usernameSelector = await findFirstVisibleSelector(page, usernameSelectors, 10000);
            const passwordSelector = await findFirstVisibleSelector(page, passwordSelectors, 10000);
            console.log(`🔎 Username selector matched: ${usernameSelector}`);
            console.log(`🔎 Password selector matched: ${passwordSelector}`);
            await simulateHumanTyping(page, usernameSelector, accountEmail);
            await randomDelay(800, 1500); 
            await simulateHumanTyping(page, passwordSelector, accountPassword);
            await randomDelay(500, 1200);

            console.log('🖱️  Clicking Login...');
            const loginButtonSelector = await findFirstVisibleSelector(page, loginButtonSelectors, 10000);
            console.log(`🔎 Login button selector matched: ${loginButtonSelector}`);
            await page.click(loginButtonSelector);
            await waitForPostLoginState(page, LOGIN_SUCCESS_SELECTOR);

            const loggedIn = await hasReachedAuthenticatedState(page, {
                loginSuccessSelector: LOGIN_SUCCESS_SELECTOR,
                loginUrl: targetLoginUrl,
                dashboardUrl,
                usernameSelectors,
                passwordSelectors,
            });
            if (!loggedIn) {
                throw new Error('Login did not reach an authenticated state. Check credentials, cookies, or site-side verification.');
            }

            console.log('✅ Login successful!');

            const newCookies = await page.cookies();
            saveSessionCookies(newCookies);
            console.log('💾 New Copart session cookies saved.');

            console.log(`📊 Navigating to Lots Won: ${dashboardUrl}...`);
            await safeGoto(page, dashboardUrl, { waitUntil: 'domcontentloaded', timeout: 60000 });
        }

        // --- DATA EXTRACTION LOGIC ---
        console.log('🔍 Waiting for invoice/lot data to load...');
        
        // Wait for the table data to render (React/Angular takes a moment)
        await randomDelay(3000, 5000); 

        const dashboardSnapshot = await extractDashboardSnapshot(page, extractionSelectors);
        const pageSnapshots = normalizePageSnapshots(await extractPageSnapshots(page, COPART_PAGE_TARGETS));
        const enrichedPageSnapshots = await enrichPageSnapshotsWithLotDetails(page, pageSnapshots);

        console.log(`💰 Extracted Data: ${normalizeExtractedData(dashboardSnapshot.summary)}`);
        console.log('📦 Structured Copart Snapshot:');
        console.log(JSON.stringify({
            ...dashboardSnapshot,
            pageSnapshots: enrichedPageSnapshots,
        }, null, 2));

    } catch (error) {
        const message = error instanceof Error ? error.message : 'Unknown error';
        console.error('❌ An error occurred:', message);
        await logPageDiagnostics(page);
        await safeCaptureScreenshot(page, `${ERROR_SCREENSHOT_PREFIX}-${Date.now()}.png`);
    } finally {
        console.log('🛑 Closing browser...');
        if (browser) {
            await browser.close();
        }
    }
})();
