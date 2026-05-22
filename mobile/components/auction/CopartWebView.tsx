import React, { useRef, useState, useEffect } from 'react';
import { View, StyleSheet, ActivityIndicator, Text } from 'react-native';
import { WebView } from 'react-native-webview';

export interface CopartWebViewProps {
  initialUrl: string;
  cookies: Array<{
    name: string;
    value: string;
    domain: string;
    path: string;
    secure: boolean;
  }>;
  onBidAttempt?: (amount: number, lotNumber: string) => void;
  onError?: (error: string) => void;
}

const INJECTED_JS_SPY = `
  (function() {
    // Override console.log temporarily so we don't spam RN if not needed
    if (window.CopartSpyInjected) return;
    window.CopartSpyInjected = true;

    var meta = document.createElement('meta');
    meta.name = 'viewport';
    meta.content = 'width=device-width, initial-scale=1.0, maximum-scale=3.0, user-scalable=yes';

    // Hide everything except the bidding section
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

      /* Allow the native mobile view to take full proportions */
      html, body, #root, #app, .auction-app {
        width: 100% !important;
        height: 100% !important;
        overflow-x: hidden !important;
      }
    \`;

    function doInject() {
      if (document.head) {
        document.head.appendChild(meta);
        document.head.appendChild(style);
      }
    }

    if (document.head) {
      doInject();
    } else {
      document.addEventListener('DOMContentLoaded', doInject);
    }

    // 1. Cookie Injection Fallback
    // Sometimes RN WebView cookies don't stick immediately, we can force document cookies
    // (Injected dynamically below before this script)

    // 2. Intercept Bidding Actions
    // Copart uses an iframe or dynamic React DOM for live bidding.
    // We attach a mutation observer to catch when the bid button renders.
    
    function notifyReactNative(type, payload) {
      window.ReactNativeWebView.postMessage(JSON.stringify({ type, payload }));
    }

    const observer = new MutationObserver((mutations) => {
      // Find the Copart bid button - their class names often change, but often contain "bid-button" or "place-bid"
      // or we look for the submit button inside the bidding block.
      const bidButtons = document.querySelectorAll('button.place-bid-btn, button[data-uname="placeBidButton"]');
      
      bidButtons.forEach(btn => {
        if (!btn.dataset.spyAttached) {
          btn.dataset.spyAttached = 'true';
          
          const clone = btn.cloneNode(true);
          btn.parentNode.replaceChild(clone, btn); // Replace to strip original listeners
          
          clone.addEventListener('click', (e) => {
            e.preventDefault();
            e.stopPropagation();
            
            // Extract the bid amount from the UI (often next to the button or via data attr)
            const amountEl = document.querySelector('.current-bid-amount, [data-uname="bidAmount"]');
            const amountExtracted = amountEl ? parseFloat(amountEl.innerText.replace(/[^0-9.]/g, '')) : 0;
            
            notifyReactNative('BID_ATTEMPT_BLOCKED', { amount: amountExtracted });
            
            // In a real flow, the app verifies and then could call back: 
            // window.executeRealBid() -> which we would programmatically click the original btn.
            // For now, let's keep the original around hidden, or rely on a global hook.
          });
        }
      });
    });

    observer.observe(document.body, { childList: true, subtree: true });

    // Let the React Native App know we are alive and spying
    notifyReactNative('SPY_READY', {});
  })();
  true;
`;

export function CopartWebView({ initialUrl, cookies, onBidAttempt, onError }: CopartWebViewProps) {
  const webviewRef = useRef<WebView>(null);
  const [isInjecting, setIsInjecting] = useState(true);

  // Note: we don't filter out httpOnly cookies here because adding them via JS is the only way
  // to get the WebView to send them on subsequent cross-domain requests without a native module.
  const cookieInjectionScript =
    cookies
      .map(
        (c) =>
          `document.cookie = "${c.name}=${c.value}; domain=${c.domain || '.copart.com'}; path=${c.path || '/'}; ${c.secure ? 'secure;' : ''}";`,
      )
      .join('\\n') +
    '\\n' +
    INJECTED_JS_SPY;

  const handleMessage = (event: any) => {
    try {
      const data = JSON.parse(event.nativeEvent.data);
      if (data.type === 'SPY_READY') {
        console.log('[CopartWebView] Spy script successfully injected and running.');
      } else if (data.type === 'BID_ATTEMPT_BLOCKED') {
        console.log('[CopartWebView] Intercepted Bid Attempt: $', data.payload.amount);
        if (onBidAttempt) {
          // Pass the lot number - we can expand the spy to extract lot number from the DOM
          // but we usually know it from the route.
          onBidAttempt(data.payload.amount, 'UNKNOWN');
        }
      }
    } catch (e) {
      console.warn('Unknown message from WebView', event.nativeEvent.data);
    }
  };

  return (
    <View style={styles.container}>
      <WebView
        ref={webviewRef}
        source={{ uri: initialUrl }}
        sharedCookiesEnabled={true}
        javaScriptEnabled={true}
        userAgent="Mozilla/5.0 (iPhone; CPU iPhone OS 16_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/16.6 Mobile/15E148 Safari/604.1"
        scalesPageToFit={false}
        injectedJavaScriptBeforeContentLoaded={cookieInjectionScript}
        onMessage={handleMessage}
        startInLoadingState={true}
        renderLoading={() => (
          <View style={styles.loader}>
            <ActivityIndicator size="large" color="#0066cc" />
            <Text style={styles.loaderText}>Securing Auction Connection...</Text>
          </View>
        )}
        onError={(syntheticEvent) => {
          const { nativeEvent } = syntheticEvent;
          if (onError) onError(nativeEvent.description);
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#fff',
  },
  loader: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: '#f8f9fa',
  },
  loaderText: {
    marginTop: 10,
    color: '#666',
    fontSize: 16,
    fontWeight: '600',
  },
});
