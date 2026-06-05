import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  Image,
  Modal,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Redirect, useLocalSearchParams, useRouter } from 'expo-router';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { WebView, WebViewMessageEvent } from 'react-native-webview';

import Colors from '@/constants/colors';
import { ApiError, post } from '@/lib/api';
import { normalizeCopartTargetUrl } from '@/lib/copart-url';
import { canAccessRealtimeCopartAuctions, getDefaultMobileRouteForRole } from '@/lib/role-access';
import { useAuthStore } from '@/store/auth-store';
import { useLiveBidding } from '@/hooks/useLiveBidding';

type WebviewCookie = {
  name: string;
  value: string;
  domain?: string;
  path?: string;
  expires?: number;
  secure?: boolean;
  httpOnly?: boolean;
  sameSite?: 'Strict' | 'Lax' | 'None' | undefined;
};

type WebviewSessionResponse = {
  accountId: string;
  dealerId: string;
  platform: 'copart';
  targetUrl: string;
  lotNumber: string | null;
  vehicleId: string | null;
  loginMode: 'cached' | 'fresh';
  cookieExpiresAt: string | null;
  cookieHeader: string;
  cookies: WebviewCookie[];
};

type BidCheckResponse = {
  accountId: string;
  vehicleId: string | null;
  lotNumber: string;
  amount: number;
  allowed: boolean;
  message: string;
  maxAllowedAmount: number | null;
  remainingDailyBids: number | null;
};

type BidSuccessResponse = {
  accountId: string;
  vehicleId: string;
  lotNumber: string;
  amount: number;
  message: string;
  localBidId: string;
};

type WebviewMessage =
  | { type: 'ready'; url: string }
  | { type: 'bidMissingAmount' }
  | {
      type: 'bidOutcome';
      id: string;
      lotNumber: string;
      vehicleId: string | null;
      amount: number;
      status: 'success' | 'error';
      currentUrl: string;
      message: string;
    }
  | {
      type: 'bidIntercept';
      id: string;
      lotNumber: string;
      vehicleId: string | null;
      amount: number;
      currentUrl: string;
    };

const toSingle = (value: string | string[] | undefined) =>
  Array.isArray(value) ? value[0] : value;

const escapeForInjectedString = (value: string) =>
  value.replace(/\\/g, '\\\\').replace(/'/g, "\\'").replace(/`/g, '\\`').replace(/\$/g, '\\\$');

const buildInjectedScript = (session: WebviewSessionResponse) => {
  const successPatterns = [
    'your bid has been placed',
    'bid placed',
    'pre-bid submitted',
    'you are winning',
  ];
  const errorPatterns = [
    'invalid bid',
    'minimum bid',
    'enter a valid',
    'unable to place bid',
    'not eligible',
    'error',
  ];
  const cookiePayload = session.cookies.map((cookie) => ({
    name: cookie.name,
    value: cookie.value,
    domain: cookie.domain,
    path: cookie.path,
    secure: cookie.secure,
    sameSite: cookie.sameSite,
  }));

  return `
    (function() {
      if (window.__JXBIDDING_SECURE_AUCTION__) {
        return true;
      }

      window.__JXBIDDING_SECURE_AUCTION__ = true;
      window.__JXBIDDING_CONTEXT__ = ${JSON.stringify({
        accountId: session.accountId,
        lotNumber: session.lotNumber,
        vehicleId: session.vehicleId,
      })};

      var style = document.createElement('style');
      style.textContent = \`
        /* Hide ONLY the main site header/footers, not the auction layout */
        header, #header, .header-wrapper, [data-uname="header"],
        footer, #footer, .footer-wrapper, [data-uname="footer"],
        .cookie-consent-banner, #cookie-consent, .cookie-banner,
        .smart-banner, .app-banner
        {
          display: none !important;
        }

        /* Hide Copart's default bidding panel since we are using a custom Native UI */
        .bidding-area, .bidding-panel, .bid-actions, [class*="biddingArea"], #widget-bid-panel, .biddingWidget
        {
          display: none !important;
        }

        /* Prevent desktop scaling overflow */
        body {
          -webkit-text-size-adjust: 100%;
        }
      \`;

      function doInject() {
        if (!document.head) return;
        
        var viewport = document.querySelector('meta[name=viewport]');
        if (!viewport) {
          viewport = document.createElement('meta');
          viewport.name = 'viewport';
          document.head.appendChild(viewport);
        }
        viewport.content = 'width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no, viewport-fit=cover';

        if (!document.getElementById('jxbidding-injected-styles')) {
          style.id = 'jxbidding-injected-styles';
          document.head.appendChild(style);
        }
      }

      doInject();
      document.addEventListener('DOMContentLoaded', doInject);
      
      // Attempt to ensure viewport sticks around in SPAs
      setTimeout(doInject, 1000);
      setTimeout(doInject, 3000);

      if (document.head) {
        doInject();
      } else {
        document.addEventListener('DOMContentLoaded', doInject);
      }

      var ACTIVE_BID_KEY = '__JXBIDDING_ACTIVE_BID__';
      var successPatterns = ${JSON.stringify(successPatterns)};
      var errorPatterns = ${JSON.stringify(errorPatterns)};

      var bootstrapCookies = ${JSON.stringify(cookiePayload)};
      bootstrapCookies.forEach(function(cookie) {
        try {
          var parts = [
            cookie.name + '=' + cookie.value,
            'path=' + (cookie.path || '/'),
          ];
          if (cookie.domain) {
            parts.push('domain=' + cookie.domain);
          } else {
            parts.push('domain=.copart.com');
          }
          if (cookie.secure) parts.push('Secure');
          if (cookie.sameSite) parts.push('SameSite=' + cookie.sameSite);
          document.cookie = parts.join('; ');
        } catch (error) {}
      });

      // Fallback: If Copart dropped the headers and went to login, bounce to the secure auction dashboard
      if (window.location.pathname.toLowerCase().indexOf('login') >= 0 || window.location.pathname === '/') {
        window.location.replace(${JSON.stringify(session.targetUrl)});
        return true;
      }

      var pendingClicks = Object.create(null);
      var outcomeObserver = null;
      var outcomeInterval = null;

      function loadActiveBid() {
        try {
          var raw = sessionStorage.getItem(ACTIVE_BID_KEY);
          return raw ? JSON.parse(raw) : null;
        } catch (error) {
          return null;
        }
      }

      function saveActiveBid(value) {
        try {
          sessionStorage.setItem(ACTIVE_BID_KEY, JSON.stringify(value));
        } catch (error) {}
      }

      function clearActiveBid() {
        try {
          sessionStorage.removeItem(ACTIVE_BID_KEY);
        } catch (error) {}
      }

      function cleanupOutcomeWatch() {
        if (outcomeObserver) {
          outcomeObserver.disconnect();
          outcomeObserver = null;
        }

        if (outcomeInterval) {
          clearInterval(outcomeInterval);
          outcomeInterval = null;
        }
      }

      function normalize(value) {
        return String(value || '').replace(/\s+/g, ' ').trim().toLowerCase();
      }

      function isVisible(element) {
        if (!element) return false;
        var style = window.getComputedStyle(element);
        return style.display !== 'none' && style.visibility !== 'hidden' && element.offsetParent !== null;
      }

      function isBidElement(element) {
        var haystack = normalize([
          element.innerText,
          element.textContent,
          element.getAttribute('aria-label'),
          element.getAttribute('title'),
          element.getAttribute('value'),
          element.getAttribute('data-uname'),
        ].filter(Boolean).join(' '));

        return ['bid now', 'place bid', 'submit bid', 'pre-bid', 'join auction', 'confirm bid', 'continue'].some(function(pattern) {
          return haystack.indexOf(pattern) >= 0;
        });
      }

      function parseAmount(value) {
        var raw = String(value || '').replace(/[^0-9.]/g, '');
        if (!raw) return null;
        var parsed = Number.parseFloat(raw);
        return Number.isFinite(parsed) ? parsed : null;
      }

      function findBidAmount(element) {
        var containers = [];
        if (element.closest) {
          var form = element.closest('form');
          if (form) containers.push(form);
          var dialog = element.closest('[role="dialog"], .modal, .drawer, .panel');
          if (dialog) containers.push(dialog);
        }
        containers.push(document);

        for (var i = 0; i < containers.length; i += 1) {
          var container = containers[i];
          var inputs = Array.prototype.slice.call(container.querySelectorAll('input, textarea'));
          for (var j = 0; j < inputs.length; j += 1) {
            var input = inputs[j];
            if (!isVisible(input) || input.disabled || input.readOnly) continue;
            var haystack = normalize([
              input.name,
              input.id,
              input.placeholder,
              input.getAttribute('aria-label'),
              input.getAttribute('title'),
              input.getAttribute('data-uname'),
              input.type,
            ].filter(Boolean).join(' '));

            if (haystack.indexOf('bid') >= 0 || haystack.indexOf('max') >= 0 || haystack.indexOf('pre') >= 0) {
              var parsed = parseAmount(input.value);
              if (parsed && parsed > 0) return parsed;
            }
          }
        }

        var selectedText = window.getSelection ? window.getSelection().toString() : '';
        return parseAmount(selectedText);
      }

      function postMessage(payload) {
        if (!window.ReactNativeWebView || !window.ReactNativeWebView.postMessage) return;
        window.ReactNativeWebView.postMessage(JSON.stringify(payload));
      }

      function emitBidOutcome(status, message) {
        var activeBid = loadActiveBid();
        if (!activeBid) {
          cleanupOutcomeWatch();
          return;
        }

        postMessage({
          type: 'bidOutcome',
          id: activeBid.id,
          lotNumber: activeBid.lotNumber,
          vehicleId: activeBid.vehicleId,
          amount: activeBid.amount,
          status: status,
          currentUrl: location.href,
          message: message,
        });
        clearActiveBid();
        cleanupOutcomeWatch();
      }

      function checkBidOutcome() {
        var activeBid = loadActiveBid();
        if (!activeBid) {
          cleanupOutcomeWatch();
          return;
        }

        var text = normalize(document.body && document.body.innerText);

        if (errorPatterns.some(function(pattern) { return text.indexOf(pattern) >= 0; })) {
          emitBidOutcome('error', 'Copart displayed an error after bid submission.');
          return;
        }

        if (successPatterns.some(function(pattern) { return text.indexOf(pattern) >= 0; })) {
          emitBidOutcome('success', 'Copart confirmed the bid on the live page.');
          return;
        }

        if (Date.now() - activeBid.startedAt > 20000) {
          cleanupOutcomeWatch();
        }
      }

      function ensureOutcomeWatch() {
        cleanupOutcomeWatch();

        if (!loadActiveBid()) {
          return;
        }

        if (!document.body) {
          setTimeout(ensureOutcomeWatch, 300);
          return;
        }

        outcomeObserver = new MutationObserver(function() {
          checkBidOutcome();
        });
        outcomeObserver.observe(document.body, {
          subtree: true,
          childList: true,
          characterData: true,
        });
        outcomeInterval = setInterval(checkBidOutcome, 1000);
        checkBidOutcome();
      }

      window.__JXBIDDING_APPROVE_BID__ = function(id, allowed, payload) {
        var pending = pendingClicks[id];
        if (!pending) return;

        var target = pending.element;

        delete pendingClicks[id];
        delete target.dataset.jxbiddingPending;

        if (!allowed) {
          clearActiveBid();
          if (payload && payload.message) {
            alert(payload.message);
          }
          return;
        }

        saveActiveBid({
          id: id,
          lotNumber: pending.lotNumber,
          vehicleId: pending.vehicleId,
          amount: pending.amount,
          startedAt: Date.now(),
        });
        ensureOutcomeWatch();
        target.dataset.jxbiddingApproved = '1';
        setTimeout(function() {
          try {
            if (typeof target.click === 'function') {
              target.click();
            } else {
              target.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, view: window }));
            }
          } finally {
            setTimeout(function() {
              delete target.dataset.jxbiddingApproved;
            }, 1500);
          }
        }, 0);
      };

      document.addEventListener('click', function(event) {
        var origin = event.target;
        if (!origin || !origin.closest) return;

        var target = origin.closest('button, a, [role="button"], input[type="button"], input[type="submit"]');
        if (!target || target.dataset.jxbiddingApproved === '1' || !isVisible(target) || !isBidElement(target)) {
          return;
        }

        var amount = findBidAmount(target);
        if (!amount || amount <= 0) {
          event.preventDefault();
          event.stopPropagation();
          if (typeof event.stopImmediatePropagation === 'function') {
            event.stopImmediatePropagation();
          }
          postMessage({ type: 'bidMissingAmount' });
          return;
        }

        var id = 'secure-bid-' + Date.now() + '-' + Math.random().toString(36).slice(2);
        pendingClicks[id] = {
          element: target,
          lotNumber: window.__JXBIDDING_CONTEXT__.lotNumber,
          vehicleId: window.__JXBIDDING_CONTEXT__.vehicleId,
          amount: amount,
        };
        target.dataset.jxbiddingPending = '1';

        event.preventDefault();
        event.stopPropagation();
        if (typeof event.stopImmediatePropagation === 'function') {
          event.stopImmediatePropagation();
        }

        postMessage({
          type: 'bidIntercept',
          id: id,
          lotNumber: window.__JXBIDDING_CONTEXT__.lotNumber,
          vehicleId: window.__JXBIDDING_CONTEXT__.vehicleId,
          amount: amount,
          currentUrl: location.href,
        });
      }, true);

      ensureOutcomeWatch();
      postMessage({ type: 'ready', url: location.href });
      return true;
    })();
    true;
  `;
};

export default function LiveAuctionScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const userRole = useAuthStore((state) => state.user?.role);
  const params = useLocalSearchParams<{
    accountId?: string | string[];
    lotNumber?: string | string[];
    vehicleId?: string | string[];
    sourceUrl?: string | string[];
    mode?: string | string[];
    label?: string | string[];
    imageUrl?: string | string[];
    estimatedValue?: string | string[];
    currentBid?: string | string[];
    titleCode?: string | string[];
    damage?: string | string[];
  }>();
  const webViewRef = useRef<WebView>(null);

  const accountId = toSingle(params.accountId);
  const lotNumber = toSingle(params.lotNumber);
  const vehicleId = toSingle(params.vehicleId);
  const sourceUrl = toSingle(params.sourceUrl);
  const mode = toSingle(params.mode);
  const isViewList = mode === 'view-list';

  // New params for display
  const label = toSingle(params.label) || 'Unknown Vehicle';
  const imageUrl = toSingle(params.imageUrl);
  const estimatedValue = toSingle(params.estimatedValue);
  const currentBid = toSingle(params.currentBid);
  const titleCode = toSingle(params.titleCode) || 'Unknown';
  const damage = toSingle(params.damage) || 'Unknown';

  const [session, setSession] = useState<WebviewSessionResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [currentUrl, setCurrentUrl] = useState<string | null>(null);
  const [approvingBid, setApprovingBid] = useState(false);
  const [syncingBid, setSyncingBid] = useState(false);
  const [controlsVisible, setControlsVisible] = useState(true);

  // Real-time pure native bid state
  const [liveBidAmount, setLiveBidAmount] = useState<number | null>(null);
  const [isFullScreenImageVisible, setIsFullScreenImageVisible] = useState(false);

  const { isConnected, isOnline, phase } = useLiveBidding<{ amount: number }>(
    { type: 'vehicle', id: vehicleId },
    'bidUpdate',
    (payload) => {
      setLiveBidAmount(payload.amount);
    },
  );

  const handledBidOutcomesRef = useRef<Set<string>>(new Set());
  const controlsHideTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const loadSession = useCallback(async () => {
    if (!accountId) {
      setError('Missing Copart account context for this secure auction screen.');
      setLoading(false);
      return;
    }

    setLoading(true);
    setError(null);
    setControlsVisible(true);

    try {
      const normalizedTargetUrl = normalizeCopartTargetUrl(sourceUrl, lotNumber);
      const response = await post<
        WebviewSessionResponse,
        { accountId: string; lotNumber?: string; vehicleId?: string; targetUrl?: string }
      >('/auction-accounts/copart-live/webview-session', {
        accountId,
        ...(lotNumber ? { lotNumber } : {}),
        ...(vehicleId ? { vehicleId } : {}),
        ...(normalizedTargetUrl ? { targetUrl: normalizedTargetUrl } : {}),
      });

      setSession(response);
      setCurrentUrl(response.targetUrl);
    } catch (sessionError) {
      const message =
        sessionError instanceof ApiError
          ? sessionError.message
          : 'Could not prepare the secure auction session.';
      setError(message);
    } finally {
      setLoading(false);
    }
  }, [accountId, isViewList, lotNumber, sourceUrl, vehicleId]);

  useEffect(() => {
    void loadSession();
  }, [loadSession]);

  useEffect(
    () => () => {
      if (controlsHideTimerRef.current) {
        clearTimeout(controlsHideTimerRef.current);
        controlsHideTimerRef.current = null;
      }
    },
    [],
  );

  const showControlsTemporarily = useCallback((durationMs = 2600) => {
    setControlsVisible(true);

    if (controlsHideTimerRef.current) {
      clearTimeout(controlsHideTimerRef.current);
    }

    controlsHideTimerRef.current = setTimeout(() => {
      setControlsVisible(false);
      controlsHideTimerRef.current = null;
    }, durationMs);
  }, []);

  const submitNativeBid = useCallback(
    async (amount: number) => {
      if (!accountId || !vehicleId || !lotNumber) {
        Alert.alert('Error', 'Missing auction context');
        return;
      }

      setApprovingBid(true);
      try {
        // Direct API call to backend to place bid in the background automation
        await post('/auction-accounts/copart-live/bids', {
          accountId,
          vehicleId,
          lotNumber,
          amount,
        });

        // Optimistically update the UI
        setLiveBidAmount(amount);
        Alert.alert('Bid Queued', `Your bid for $${amount} was queued successfully.`);
      } catch (e) {
        Alert.alert('Bid Failed', e instanceof ApiError ? e.message : 'Unknown error');
      } finally {
        setApprovingBid(false);
      }
    },
    [accountId, vehicleId, lotNumber],
  );

  const injectedScript = useMemo(() => (session ? buildInjectedScript(session) : ''), [session]);

  const handleApprovalResult = useCallback((id: string, result: BidCheckResponse) => {
    const payload = escapeForInjectedString(JSON.stringify({ message: result.message }));
    webViewRef.current?.injectJavaScript(
      `window.__JXBIDDING_APPROVE_BID__('${escapeForInjectedString(id)}', ${result.allowed ? 'true' : 'false'}, JSON.parse('${payload}')); true;`,
    );
  }, []);

  const handleMessage = useCallback(
    async (event: WebViewMessageEvent) => {
      if (!session || approvingBid) {
        return;
      }

      let message: WebviewMessage;

      try {
        message = JSON.parse(event.nativeEvent.data) as WebviewMessage;
      } catch {
        return;
      }

      if (message.type === 'ready') {
        setCurrentUrl(message.url);
        showControlsTemporarily();
        return;
      }

      if (message.type === 'bidMissingAmount') {
        Alert.alert('Bid amount required', 'Enter a bid amount in Copart before continuing.');
        return;
      }

      if (message.type === 'bidOutcome') {
        if (handledBidOutcomesRef.current.has(message.id)) {
          return;
        }

        handledBidOutcomesRef.current.add(message.id);
        setCurrentUrl(message.currentUrl);

        if (message.status === 'error') {
          Alert.alert('Bid failed', message.message);
          return;
        }

        setSyncingBid(true);

        try {
          const result = await post<
            BidSuccessResponse,
            {
              accountId: string;
              lotNumber: string;
              vehicleId?: string;
              amount: number;
              targetUrl?: string;
            }
          >('/auction-accounts/copart-live/bid-success', {
            accountId: session.accountId,
            lotNumber: message.lotNumber,
            amount: message.amount,
            ...(message.vehicleId ? { vehicleId: message.vehicleId } : {}),
            ...(message.currentUrl ? { targetUrl: message.currentUrl } : {}),
          });

          Alert.alert('Bid recorded', result.message);
        } catch (bidError) {
          const bidErrorMessage =
            bidError instanceof ApiError
              ? bidError.message
              : 'Copart accepted the bid, but the local workspace could not record it yet.';
          Alert.alert('Bid accepted upstream', bidErrorMessage);
        } finally {
          setSyncingBid(false);
        }

        return;
      }

      if (message.type !== 'bidIntercept') {
        return;
      }

      setApprovingBid(true);

      try {
        const result = await post<
          BidCheckResponse,
          {
            accountId: string;
            lotNumber: string;
            vehicleId?: string;
            amount: number;
            targetUrl?: string;
          }
        >('/auction-accounts/copart-live/bid-check', {
          accountId: session.accountId,
          lotNumber: message.lotNumber,
          amount: message.amount,
          ...(message.vehicleId ? { vehicleId: message.vehicleId } : {}),
          ...(message.currentUrl ? { targetUrl: message.currentUrl } : {}),
        });

        if (!result.allowed) {
          Alert.alert('Bid blocked', result.message);
        }

        handleApprovalResult(message.id, result);
      } catch (bidError) {
        const blockedMessage =
          bidError instanceof ApiError
            ? bidError.message
            : 'The bid could not be approved right now.';
        Alert.alert('Bid blocked', blockedMessage);
        handleApprovalResult(message.id, {
          accountId: session.accountId,
          vehicleId: message.vehicleId,
          lotNumber: message.lotNumber,
          amount: message.amount,
          allowed: false,
          message: blockedMessage,
          maxAllowedAmount: null,
          remainingDailyBids: null,
        });
      } finally {
        setApprovingBid(false);
      }
    },
    [approvingBid, handleApprovalResult, session, showControlsTemporarily],
  );

  const shouldStartLoad = useCallback((request: { url: string }) => {
    if (!request.url || request.url === 'about:blank') {
      return true;
    }

    try {
      const parsed = new URL(request.url);
      const hostname = parsed.hostname.toLowerCase();
      return (
        parsed.protocol === 'https:' &&
        (hostname === 'copart.com' ||
          hostname === 'www.copart.com' ||
          hostname.endsWith('.copart.com'))
      );
    } catch {
      return false;
    }
  }, []);

  if (userRole && !canAccessRealtimeCopartAuctions(userRole)) {
    return <Redirect href={getDefaultMobileRouteForRole(userRole)} />;
  }

  const loadingSubtitle = isViewList
    ? 'Preparing authenticated Copart view list…'
    : 'Preparing authenticated Copart session…';
  const loadingHelperText = isViewList
    ? 'Preparing secure Copart view list…'
    : 'Preparing secure WebView session…';
  const errorTitle = isViewList ? 'View list unavailable' : 'Secure auction unavailable';

  return (
    <View style={styles.container}>
      <Modal
        visible={isFullScreenImageVisible}
        transparent={true}
        animationType="fade"
        onRequestClose={() => setIsFullScreenImageVisible(false)}
      >
        <View style={styles.fullScreenModalContainer}>
          <TouchableOpacity
            style={[styles.fullScreenCloseButton, { top: insets.top + 10 }]}
            onPress={() => setIsFullScreenImageVisible(false)}
          >
            <Ionicons name="close" size={28} color={Colors.textInverse} />
          </TouchableOpacity>
          {imageUrl ? (
            <Image
              source={{ uri: imageUrl }}
              style={styles.fullScreenImage}
              resizeMode="contain"
              alt="Full Screen Vehicle"
            />
          ) : (
            <View style={styles.fullScreenPlaceholder}>
              <Ionicons name="car-outline" size={80} color={Colors.textSecondary} />
            </View>
          )}
        </View>
      </Modal>

      {/* Floating Close Button */}
      <TouchableOpacity
        style={[styles.floatingCloseButton, { top: insets.top + 10 }]}
        onPress={() => router.back()}
      >
        <Ionicons name="close" size={24} color={Colors.textInverse} />
      </TouchableOpacity>

      <View style={styles.content}>
        {loading ? (
          <View style={styles.centered}>
            <ActivityIndicator size="large" color={Colors.highlightSoft} />
            <Text style={styles.helperText}>{loadingHelperText}</Text>
          </View>
        ) : error || !session ? (
          <View style={styles.centered}>
            <Ionicons name="alert-circle-outline" size={34} color={Colors.danger} />
            <Text style={styles.errorTitle}>{errorTitle}</Text>
            <Text style={styles.helperText}>
              {error ?? 'No secure Copart session could be prepared.'}
            </Text>
            <TouchableOpacity style={styles.retryButton} onPress={() => void loadSession()}>
              <Text style={styles.retryButtonText}>Retry</Text>
            </TouchableOpacity>
          </View>
        ) : (
          <View style={styles.webviewShell}>
            <WebView
              key={`${session.accountId}:${session.cookieExpiresAt ?? 'session'}:${session.targetUrl}`}
              ref={webViewRef}
              source={{
                uri: session.targetUrl,
                headers: {
                  Cookie: session.cookieHeader,
                },
              }}
              userAgent="Mozilla/5.0 (iPhone; CPU iPhone OS 16_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/16.6 Mobile/15E148 Safari/604.1"
              scalesPageToFit={false}
              style={styles.webview}
              onMessage={(event) => void handleMessage(event)}
              onNavigationStateChange={(navState) => setCurrentUrl(navState.url)}
              onShouldStartLoadWithRequest={shouldStartLoad}
              injectedJavaScriptBeforeContentLoaded={injectedScript}
              javaScriptEnabled
              domStorageEnabled
              sharedCookiesEnabled
              thirdPartyCookiesEnabled
              allowsInlineMediaPlayback
              mediaPlaybackRequiresUserAction={false}
              setSupportMultipleWindows={false}
              originWhitelist={['*']}
              startInLoadingState
              renderLoading={() => (
                <View
                  style={[
                    styles.centered,
                    {
                      position: 'absolute',
                      top: 0,
                      left: 0,
                      right: 0,
                      bottom: 0,
                      backgroundColor: Colors.black,
                      zIndex: 100,
                    },
                  ]}
                >
                  <ActivityIndicator size="large" color={Colors.highlightSoft} />
                  <Text style={[styles.helperText, { color: Colors.textInverse }]}>
                    Loading Copart…
                  </Text>
                </View>
              )}
            />

            {syncingBid ? (
              <View style={[styles.inlineStatusPill, { top: insets.top + 10, right: 68 }]}>
                <ActivityIndicator size="small" color={Colors.textInverse} />
                <Text style={styles.inlineStatusText}>Recording bid…</Text>
              </View>
            ) : null}

            {approvingBid ? (
              <View style={styles.approvalOverlay}>
                <ActivityIndicator size="small" color={Colors.textInverse} />
                <Text style={styles.approvalText}>Checking bid policy…</Text>
              </View>
            ) : null}

            {/* CUSTOM NATIVE BIDDING UI */}
            <View style={styles.customBiddingPanel}>
              <View style={styles.biddingHeader}>
                <View style={styles.biddingHeaderCopy}>
                  <Text style={styles.vehicleTitle}>{label}</Text>
                  <Text style={styles.lotNumber}>Lot: {lotNumber}</Text>
                </View>
                <TouchableOpacity onPress={() => setIsFullScreenImageVisible(true)}>
                  {imageUrl ? (
                    <Image
                      source={{ uri: imageUrl }}
                      style={styles.thumbnailImage}
                      alt="Vehicle thumbnail"
                    />
                  ) : (
                    <View style={[styles.thumbnailImage, styles.placeholderImage]}>
                      <Ionicons name="car-outline" size={24} color={Colors.textSecondary} />
                    </View>
                  )}
                </TouchableOpacity>
              </View>

              <View style={styles.bidRow}>
                <View style={styles.currentBidContainer}>
                  <Text style={styles.currentBidLabel}>CURRENT BID</Text>
                  <Text style={styles.currentBidText}>
                    {liveBidAmount ? `$${liveBidAmount.toLocaleString()}` : currentBid || '$0'}
                  </Text>
                </View>
                <View style={styles.statusContainer}>
                  <Text style={styles.statusText}>
                    {isConnected
                      ? '● LIVE'
                      : phase === 'connecting'
                        ? 'Connecting...'
                        : 'Disconnected'}
                  </Text>
                </View>
              </View>

              <View style={styles.actionRow}>
                <TouchableOpacity
                  style={styles.bidButton}
                  onPress={() =>
                    submitNativeBid(
                      (liveBidAmount || parseInt((currentBid || '0').replace(/[^0-9]/g, ''), 10)) +
                        50,
                    )
                  }
                >
                  <Text style={styles.bidButtonText}>Bid +$50</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.bidButton, styles.monsterBidButton]}
                  onPress={() =>
                    submitNativeBid(
                      (liveBidAmount || parseInt((currentBid || '0').replace(/[^0-9]/g, ''), 10)) +
                        100,
                    )
                  }
                >
                  <Text style={styles.bidButtonText}>Bid +$100</Text>
                </TouchableOpacity>
              </View>
            </View>
          </View>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#000000',
  },
  floatingCloseButton: {
    position: 'absolute',
    left: 16,
    zIndex: 999,
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: 'rgba(0, 0, 0, 0.5)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  contentStylePlaceholderToBeRemovedLaterSoThatIcanReplaceItProperly: {
    flexDirection: 'row',
    backgroundColor: Colors.card,
    marginHorizontal: 16,
    marginBottom: 8,
    borderRadius: 8,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: Colors.border,
  },
  vehicleImage: {
    width: 120,
    height: 100,
    backgroundColor: Colors.surfaceRaised,
  },
  placeholderImage: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  customBiddingPanel: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    backgroundColor: Colors.card,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    padding: 20,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: -4 },
    shadowOpacity: 0.1,
    shadowRadius: 10,
    elevation: 10,
  },
  biddingHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 16,
  },
  biddingHeaderCopy: {
    flex: 1,
    paddingRight: 12,
  },
  thumbnailImage: {
    width: 60,
    height: 60,
    borderRadius: 8,
    backgroundColor: Colors.surfaceRaised,
  },
  fullScreenModalContainer: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.95)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  fullScreenCloseButton: {
    position: 'absolute',
    right: 16,
    zIndex: 999,
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: 'rgba(255, 255, 255, 0.2)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  fullScreenImage: {
    width: '100%',
    height: '100%',
  },
  fullScreenPlaceholder: {
    alignItems: 'center',
    justifyContent: 'center',
    width: '100%',
    height: '100%',
  },
  lotNumber: {
    fontSize: 14,
    color: Colors.textSecondary,
    fontWeight: '600',
  },
  bidRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 20,
    backgroundColor: Colors.background,
    padding: 16,
    borderRadius: 12,
  },
  currentBidContainer: {
    flex: 1,
  },
  currentBidLabel: {
    fontSize: 12,
    color: Colors.textSecondary,
    fontWeight: '700',
    marginBottom: 4,
  },
  currentBidText: {
    fontSize: 28,
    fontWeight: '700',
    color: Colors.slate,
  },
  statusContainer: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    backgroundColor: '#E8F5E9',
    borderRadius: 16,
  },
  statusText: {
    color: '#2E7D32',
    fontWeight: '700',
    fontSize: 14,
  },
  actionRow: {
    flexDirection: 'row',
    gap: 12,
  },
  bidButton: {
    flex: 1,
    backgroundColor: Colors.primary,
    paddingVertical: 16,
    borderRadius: 12,
    alignItems: 'center',
  },
  monsterBidButton: {
    backgroundColor: '#D32F2F',
  },
  bidButtonText: {
    color: Colors.textInverse,
    fontSize: 16,
    fontWeight: '700',
  },
  vehicleDetails: {
    flex: 1,
    padding: 10,
    justifyContent: 'center',
  },
  vehicleTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: Colors.slate,
    marginBottom: 2,
  },
  vehicleText: {
    fontSize: 12,
    color: Colors.textSecondary,
    marginBottom: 2,
  },
  trackButton: {
    alignSelf: 'flex-start',
    marginTop: 4,
    paddingHorizontal: 12,
    paddingVertical: 4,
    borderRadius: 4,
    backgroundColor: Colors.surfaceRaised,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  trackButtonText: {
    fontSize: 12,
    fontWeight: '600',
    color: Colors.slate,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginHorizontal: 16,
    marginTop: 10,
    marginBottom: 12,
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: Colors.border,
    backgroundColor: Colors.card,
    shadowColor: Colors.slate,
    shadowOpacity: 0.05,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
    elevation: 4,
  },
  headerButton: {
    width: 40,
    height: 40,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: Colors.surfaceRaised,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  headerCopy: {
    flex: 1,
    gap: 2,
  },
  eyebrow: {
    color: Colors.highlightSoft,
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.8,
    textTransform: 'uppercase',
  },
  title: {
    color: Colors.slate,
    fontSize: 19,
    fontWeight: '700',
  },
  subtitle: {
    color: Colors.textSecondary,
    fontSize: 12,
    lineHeight: 18,
  },
  content: {
    flex: 1,
  },
  webviewShell: {
    flex: 1,
    backgroundColor: Colors.black,
  },
  webview: {
    flex: 1,
    backgroundColor: Colors.black,
  },
  centered: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
    paddingHorizontal: 24,
    backgroundColor: Colors.background,
  },
  helperText: {
    color: Colors.textSecondary,
    fontSize: 14,
    textAlign: 'center',
    lineHeight: 20,
  },
  errorTitle: {
    color: Colors.slate,
    fontSize: 18,
    fontWeight: '700',
  },
  retryButton: {
    marginTop: 8,
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderRadius: 8,
    backgroundColor: Colors.gold,
  },
  retryButtonText: {
    color: Colors.textInverse,
    fontSize: 14,
    fontWeight: '700',
  },
  floatingControls: {
    position: 'absolute',
    left: 12,
    right: 12,
    flexDirection: 'row',
    justifyContent: 'space-between',
    pointerEvents: 'box-none',
  },
  floatingButton: {
    width: 42,
    height: 42,
    borderRadius: 4,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(17,24,39,0.72)',
  },
  revealHandle: {
    position: 'absolute',
    alignSelf: 'center',
    width: 34,
    height: 28,
    borderRadius: 999,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(17,24,39,0.62)',
  },
  inlineStatusPill: {
    position: 'absolute',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 999,
    backgroundColor: 'rgba(17,24,39,0.82)',
  },
  inlineStatusText: {
    color: Colors.textInverse,
    fontSize: 12,
    fontWeight: '700',
  },
  approvalOverlay: {
    position: 'absolute',
    right: 16,
    bottom: 20,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 8,
    backgroundColor: Colors.gold,
    shadowColor: Colors.slate,
    shadowOpacity: 0.05,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
    elevation: 6,
  },
  approvalText: {
    color: Colors.textInverse,
    fontSize: 13,
    fontWeight: '700',
  },
});
