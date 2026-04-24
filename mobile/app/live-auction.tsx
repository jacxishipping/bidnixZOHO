import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  SafeAreaView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Redirect, useLocalSearchParams, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { WebView, WebViewMessageEvent } from 'react-native-webview';

import Colors from '@/constants/colors';
import { ApiError, post } from '@/lib/api';
import { canAccessRealtimeCopartAuctions, getDefaultMobileRouteForRole } from '@/lib/role-access';
import { useAuthStore } from '@/store/auth-store';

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

type WebviewMessage =
  | { type: 'ready'; url: string }
  | { type: 'bidMissingAmount' }
  | { type: 'bidIntercept'; id: string; lotNumber: string; vehicleId: string | null; amount: number; currentUrl: string };

const toSingle = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);

const escapeForInjectedString = (value: string) =>
  value
    .replace(/\\/g, '\\\\')
    .replace(/'/g, "\\'")
    .replace(/`/g, '\\`')
    .replace(/\$/g, '\\\$');

const buildInjectedScript = (session: WebviewSessionResponse) => {
  const cookiePayload = session.cookies
    .filter((cookie) => !cookie.httpOnly)
    .map((cookie) => ({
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

      var bootstrapCookies = ${JSON.stringify(cookiePayload)};
      bootstrapCookies.forEach(function(cookie) {
        try {
          var parts = [
            encodeURIComponent(cookie.name) + '=' + encodeURIComponent(cookie.value),
            'path=' + (cookie.path || '/'),
          ];
          if (cookie.domain) parts.push('domain=' + cookie.domain);
          if (cookie.secure) parts.push('Secure');
          if (cookie.sameSite) parts.push('SameSite=' + cookie.sameSite);
          document.cookie = parts.join('; ');
        } catch (error) {}
      });

      var pendingClicks = Object.create(null);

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

      window.__JXBIDDING_APPROVE_BID__ = function(id, allowed, payload) {
        var target = pendingClicks[id];
        if (!target) return;

        delete pendingClicks[id];
        delete target.dataset.jxbiddingPending;

        if (!allowed) {
          if (payload && payload.message) {
            alert(payload.message);
          }
          return;
        }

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
        pendingClicks[id] = target;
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
  }>();
  const webViewRef = useRef<WebView>(null);

  const accountId = toSingle(params.accountId);
  const lotNumber = toSingle(params.lotNumber);
  const vehicleId = toSingle(params.vehicleId);
  const sourceUrl = toSingle(params.sourceUrl);

  const [session, setSession] = useState<WebviewSessionResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [currentUrl, setCurrentUrl] = useState<string | null>(null);
  const [approvingBid, setApprovingBid] = useState(false);

  if (userRole && !canAccessRealtimeCopartAuctions(userRole)) {
    return <Redirect href={getDefaultMobileRouteForRole(userRole)} />;
  }

  const loadSession = useCallback(async () => {
    if (!accountId) {
      setError('Missing Copart account context for this secure auction screen.');
      setLoading(false);
      return;
    }

    setLoading(true);
    setError(null);

    try {
      const response = await post<WebviewSessionResponse, { accountId: string; lotNumber?: string; vehicleId?: string; targetUrl?: string }>(
        '/auction-accounts/copart-live/webview-session',
        {
          accountId,
          ...(lotNumber ? { lotNumber } : {}),
          ...(vehicleId ? { vehicleId } : {}),
          ...(sourceUrl ? { targetUrl: sourceUrl } : {}),
        },
      );

      setSession(response);
      setCurrentUrl(response.targetUrl);
    } catch (sessionError) {
      const message = sessionError instanceof ApiError ? sessionError.message : 'Could not prepare the secure auction session.';
      setError(message);
    } finally {
      setLoading(false);
    }
  }, [accountId, lotNumber, sourceUrl, vehicleId]);

  useEffect(() => {
    void loadSession();
  }, [loadSession]);

  const injectedScript = useMemo(() => (session ? buildInjectedScript(session) : ''), [session]);

  const handleApprovalResult = useCallback((id: string, result: BidCheckResponse) => {
    const payload = escapeForInjectedString(JSON.stringify({ message: result.message }));
    webViewRef.current?.injectJavaScript(`window.__JXBIDDING_APPROVE_BID__('${escapeForInjectedString(id)}', ${result.allowed ? 'true' : 'false'}, JSON.parse('${payload}')); true;`);
  }, []);

  const handleMessage = useCallback(async (event: WebViewMessageEvent) => {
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
      return;
    }

    if (message.type === 'bidMissingAmount') {
      Alert.alert('Bid amount required', 'Enter a bid amount in Copart before continuing.');
      return;
    }

    if (message.type !== 'bidIntercept') {
      return;
    }

    setApprovingBid(true);

    try {
      const result = await post<BidCheckResponse, { accountId: string; lotNumber: string; vehicleId?: string; amount: number; targetUrl?: string }>(
        '/auction-accounts/copart-live/bid-check',
        {
          accountId: session.accountId,
          lotNumber: message.lotNumber,
          amount: message.amount,
          ...(message.vehicleId ? { vehicleId: message.vehicleId } : {}),
          ...(message.currentUrl ? { targetUrl: message.currentUrl } : {}),
        },
      );

      if (!result.allowed) {
        Alert.alert('Bid blocked', result.message);
      }

      handleApprovalResult(message.id, result);
    } catch (bidError) {
      const blockedMessage = bidError instanceof ApiError ? bidError.message : 'The bid could not be approved right now.';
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
  }, [approvingBid, handleApprovalResult, session]);

  const shouldStartLoad = useCallback((request: { url: string }) => {
    if (!request.url || request.url === 'about:blank') {
      return true;
    }

    try {
      const parsed = new URL(request.url);
      const hostname = parsed.hostname.toLowerCase();
      return parsed.protocol === 'https:' && (hostname === 'copart.com' || hostname === 'www.copart.com' || hostname.endsWith('.copart.com'));
    } catch {
      return false;
    }
  }, []);

  return (
    <SafeAreaView style={styles.safeArea}>
      <View style={[styles.header, { paddingTop: insets.top > 0 ? 0 : 14 }]}>
        <TouchableOpacity style={styles.headerButton} onPress={() => router.back()}>
          <Ionicons name="chevron-back" size={18} color={Colors.textPrimary} />
        </TouchableOpacity>

        <View style={styles.headerCopy}>
          <Text style={styles.eyebrow}>Secure auction</Text>
          <Text style={styles.title}>{lotNumber ? `Lot #${lotNumber}` : 'Copart Live'}</Text>
          <Text style={styles.subtitle} numberOfLines={1}>
            {loading
              ? 'Preparing authenticated Copart session…'
              : error
                ? error
                : `${session?.loginMode === 'cached' ? 'Cached' : 'Fresh'} session · ${currentUrl ?? session?.targetUrl ?? 'Copart'}`}
          </Text>
        </View>

        <TouchableOpacity style={styles.headerButton} onPress={() => void loadSession()}>
          <Ionicons name="refresh" size={18} color={Colors.highlightSoft} />
        </TouchableOpacity>
      </View>

      <View style={styles.content}>
        {loading ? (
          <View style={styles.centered}>
            <ActivityIndicator size="large" color={Colors.highlightSoft} />
            <Text style={styles.helperText}>Preparing secure WebView session…</Text>
          </View>
        ) : error || !session ? (
          <View style={styles.centered}>
            <Ionicons name="alert-circle-outline" size={34} color={Colors.danger} />
            <Text style={styles.errorTitle}>Secure auction unavailable</Text>
            <Text style={styles.helperText}>{error ?? 'No secure Copart session could be prepared.'}</Text>
            <TouchableOpacity style={styles.retryButton} onPress={() => void loadSession()}>
              <Text style={styles.retryButtonText}>Retry</Text>
            </TouchableOpacity>
          </View>
        ) : (
          <>
            <View style={styles.banner}>
              <Ionicons name="shield-checkmark-outline" size={16} color={Colors.highlightSoft} />
              <Text style={styles.bannerText}>
                Authenticated via a secure workspace session. Bid clicks are checked against dealer and broker workspace rules before Copart receives them.
              </Text>
            </View>

            <WebView
              key={`${session.accountId}:${session.cookieExpiresAt ?? 'session'}:${session.targetUrl}`}
              ref={webViewRef}
              source={{
                uri: session.targetUrl,
                headers: {
                  Cookie: session.cookieHeader,
                },
              }}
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
              originWhitelist={['https://*']}
              startInLoadingState
              renderLoading={() => (
                <View style={styles.centered}>
                  <ActivityIndicator size="large" color={Colors.highlightSoft} />
                  <Text style={styles.helperText}>Loading Copart…</Text>
                </View>
              )}
            />

            {approvingBid ? (
              <View style={styles.approvalOverlay}>
                <ActivityIndicator size="small" color={Colors.textInverse} />
                <Text style={styles.approvalText}>Checking bid policy…</Text>
              </View>
            ) : null}
          </>
        )}
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: Colors.background,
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
    borderRadius: 20,
    borderWidth: 1,
    borderColor: Colors.border,
    backgroundColor: Colors.card,
    shadowColor: Colors.shadowDark,
    shadowOpacity: 1,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 8 },
    elevation: 4,
  },
  headerButton: {
    width: 40,
    height: 40,
    borderRadius: 14,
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
    color: Colors.textPrimary,
    fontSize: 19,
    fontWeight: '800',
  },
  subtitle: {
    color: Colors.textSecondary,
    fontSize: 12,
    lineHeight: 18,
  },
  content: {
    flex: 1,
  },
  banner: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    marginHorizontal: 16,
    marginBottom: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderRadius: 18,
    backgroundColor: Colors.highlightSoftLight,
    borderWidth: 1,
    borderColor: 'rgba(212,160,23,0.16)',
  },
  bannerText: {
    flex: 1,
    color: Colors.textPrimary,
    fontSize: 12,
    lineHeight: 18,
  },
  webview: {
    flex: 1,
    backgroundColor: Colors.background,
    marginHorizontal: 16,
    marginBottom: 14,
    borderRadius: 20,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: Colors.border,
  },
  centered: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
    paddingHorizontal: 24,
    marginHorizontal: 16,
    marginBottom: 16,
    borderRadius: 20,
    backgroundColor: Colors.card,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  helperText: {
    color: Colors.textSecondary,
    fontSize: 14,
    textAlign: 'center',
    lineHeight: 20,
  },
  errorTitle: {
    color: Colors.textPrimary,
    fontSize: 18,
    fontWeight: '800',
  },
  retryButton: {
    marginTop: 8,
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderRadius: 14,
    backgroundColor: Colors.textPrimary,
  },
  retryButtonText: {
    color: Colors.textInverse,
    fontSize: 14,
    fontWeight: '800',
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
    borderRadius: 14,
    backgroundColor: Colors.textPrimary,
    shadowColor: Colors.shadowDark,
    shadowOpacity: 1,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 8 },
    elevation: 6,
  },
  approvalText: {
    color: Colors.textInverse,
    fontSize: 13,
    fontWeight: '800',
  },
});