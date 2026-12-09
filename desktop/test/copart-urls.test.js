'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const {
  isAllowedNavigation,
  resolveAppUrl,
  summarizeTargetUrl,
  isCopartCookieDomain,
  getAuctionCookieKey,
  dedupeAuctionCookies,
  normalizeAuctionCookies,
  toElectronSameSite,
  getCookieUrl,
  isAllowedCopartHost,
  isAllowedAuctionUrl,
} = require('../src/lib/copart-urls');

const ORIGIN = 'https://bidnix.io';
const APP_URL = 'https://bidnix.io';

test('isAllowedNavigation only accepts the configured origin', () => {
  assert.equal(isAllowedNavigation('https://bidnix.io/live-bidding', ORIGIN), true);
  assert.equal(isAllowedNavigation('https://evil.example/live-bidding', ORIGIN), false);
  assert.equal(isAllowedNavigation('https://bidnix.io.evil.example/', ORIGIN), false);
  assert.equal(isAllowedNavigation('not a url', ORIGIN), false);
});

test('resolveAppUrl resolves relative paths and rejects malformed input', () => {
  assert.equal(resolveAppUrl('/live-bidding', APP_URL), 'https://bidnix.io/live-bidding');
  assert.equal(resolveAppUrl('https://other.example/x', APP_URL), 'https://other.example/x');
  assert.equal(resolveAppUrl('http://[', APP_URL), null);
});

test('summarizeTargetUrl reports host, path and query without leaking the query', () => {
  assert.deepEqual(summarizeTargetUrl('https://www.copart.com/lot/123?token=secret'), {
    host: 'www.copart.com',
    path: '/lot/123',
    hasQuery: true,
  });
  assert.deepEqual(summarizeTargetUrl('https://www.copart.com/lot/123'), {
    host: 'www.copart.com',
    path: '/lot/123',
    hasQuery: false,
  });
  assert.deepEqual(summarizeTargetUrl('::::'), { host: null, path: null, hasQuery: false });
});

test('isCopartCookieDomain keeps only Copart domains', () => {
  const root = new URL('https://www.copart.com');
  assert.equal(isCopartCookieDomain('.copart.com', root), true);
  assert.equal(isCopartCookieDomain('copart.com', root), true);
  assert.equal(isCopartCookieDomain('g2auction.copart.com', root), true);
  assert.equal(isCopartCookieDomain('evil.com', root), false);
  assert.equal(isCopartCookieDomain('copart.com.evil.com', root), false);
  assert.equal(isCopartCookieDomain('', root), true);
  assert.equal(isCopartCookieDomain('', new URL('https://example.com')), false);
});

test('getAuctionCookieKey is domain/path/name based and case-normalized', () => {
  assert.equal(
    getAuctionCookieKey({ domain: '.COPART.com', path: '/', name: 'sid' }, '.copart.com'),
    '.copart.com:/:sid',
  );
  assert.equal(getAuctionCookieKey({ name: 'sid' }, '.copart.com'), '.copart.com:/:sid');
  assert.notEqual(
    getAuctionCookieKey({ domain: '.copart.com', path: '/', name: 'sid' }),
    getAuctionCookieKey({ domain: '.copart.com', path: '/other', name: 'sid' }),
  );
});

test('dedupeAuctionCookies drops foreign domains and keeps the last duplicate', () => {
  const root = new URL('https://www.copart.com');
  const cookies = dedupeAuctionCookies(
    [
      { name: 'sid', value: 'old', domain: '.copart.com', path: '/' },
      { name: 'sid', value: 'new', domain: '.copart.com', path: '/' },
      { name: 'tracker', value: 'x', domain: '.evil.com', path: '/' },
      { name: 'host', value: 'h', path: '/' },
      { name: 'nameless', value: 42 },
      null,
    ],
    root,
  );

  assert.deepEqual(
    cookies.map((cookie) => [cookie.name, cookie.value, cookie.domain]),
    [
      ['sid', 'new', '.copart.com'],
      ['host', 'h', '.copart.com'],
    ],
  );
});

test('normalizeAuctionCookies applies defaults and ignores empty input', () => {
  const root = new URL('https://www.copart.com');
  assert.deepEqual(normalizeAuctionCookies([], undefined, root), []);
  assert.deepEqual(normalizeAuctionCookies(undefined, undefined, root), []);

  const [cookie] = normalizeAuctionCookies(
    [{ name: 'sid', value: 'v', expirationDate: 123, httpOnly: 1 }],
    undefined,
    root,
  );

  assert.equal(cookie.path, '/');
  assert.equal(cookie.expires, 123);
  assert.equal(cookie.secure, true);
  assert.equal(cookie.httpOnly, true);
  assert.equal(cookie.domain, '.copart.com');
});

test('toElectronSameSite maps cookie policies', () => {
  assert.equal(toElectronSameSite('Strict'), 'strict');
  assert.equal(toElectronSameSite('lax'), 'lax');
  assert.equal(toElectronSameSite('none'), 'no_restriction');
  assert.equal(toElectronSameSite(undefined), 'unspecified');
  assert.equal(toElectronSameSite('weird'), 'unspecified');
});

test('getCookieUrl builds an origin scoped to the cookie domain', () => {
  const root = new URL('https://www.copart.com');
  assert.equal(
    getCookieUrl({ domain: '.copart.com', path: '/', secure: true }, root),
    'https://copart.com/',
  );
  assert.equal(getCookieUrl({ path: '/lot' }, root), 'https://www.copart.com/lot');
  assert.equal(
    getCookieUrl({ domain: 'g2auction.copart.com', path: 'nested', secure: false }, root),
    'http://g2auction.copart.com/nested',
  );
});

test('isAllowedCopartHost rejects lookalike hosts', () => {
  assert.equal(isAllowedCopartHost('www.copart.com'), true);
  assert.equal(isAllowedCopartHost('COPART.COM'), true);
  assert.equal(isAllowedCopartHost('copart.com.evil.com'), false);
  assert.equal(isAllowedCopartHost('notcopart.com'), false);
  assert.equal(isAllowedCopartHost(''), false);
});

test('isAllowedAuctionUrl requires https and an allow-listed host', () => {
  assert.equal(isAllowedAuctionUrl('https://www.copart.com/lot/1'), true);
  assert.equal(isAllowedAuctionUrl('https://hcaptcha.com/checksiteconfig'), true);
  assert.equal(isAllowedAuctionUrl('http://www.copart.com/lot/1'), false);
  assert.equal(isAllowedAuctionUrl('https://evil.com/'), false);
  assert.equal(isAllowedAuctionUrl('javascript:alert(1)'), false);
  assert.equal(isAllowedAuctionUrl('nope'), false);
});
