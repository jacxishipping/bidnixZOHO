import React, { useRef, useState } from 'react';
import { StyleSheet, View, ActivityIndicator, Alert } from 'react-native';
import { WebView, WebViewMessageEvent } from 'react-native-webview';

interface AuctionWebViewProps {
  url: string;
  cookies: string; // E.g. extracted session cookie string "JSESSIONID=12345; ..."
  maxBidLimit: number;
  onBidWarning?: (amount: number) => void;
  onBidAllowed?: (amount: number) => void;
}

export default function AuctionWebView({
  url,
  cookies,
  maxBidLimit,
  onBidWarning,
  onBidAllowed,
}: AuctionWebViewProps) {
  const webViewRef = useRef<WebView>(null);
  const [loading, setLoading] = useState(true);

  // The Javascript to inject into the Copart/IAAI page.
  // This script attaches an event listener to the bid button (using a hypothetical selector here).
  // When clicked, it intercepts the event and posts a message back to our React Native layer.
  const injectedJavaScript = `
    (function() {
      var meta = document.createElement('meta');
      meta.name = 'viewport';
      meta.content = 'width=device-width, initial-scale=1.0, maximum-scale=3.0, user-scalable=yes';

      // 0. Hide everything except the bidding section
      var style = document.createElement('style');
      style.textContent = \\\`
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
      \\\`;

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

      // 1. Inject Cookies
      // Setting cookies directly in JS (optional, depending on how they are passed, 
      // sometimes passing headers is safer, but this is an example of injection).
      const newCookies = "${cookies}".split(';');
      newCookies.forEach(cookie => {
        if(cookie.trim()) {
          document.cookie = cookie.trim() + "; path=/;";
        }
      });

      // 2. Intercept Bidding Button (Example Selector for a hypothetical "Place Bid" button)
      const bidBtn = document.querySelector('.place-bid-btn, #btn-place-bid, button[data-action="bid"]');
      if (bidBtn) {
        bidBtn.addEventListener('click', function(e) {
          // Prevent the default click immediately so we can validate it
          e.preventDefault();
          e.stopPropagation();
          
          // Example: Extract the bid amount from an input field on the page
          const amountInput = document.querySelector('.bid-amount-input');
          const amount = amountInput ? parseFloat(amountInput.value.replace(/[^0-9.-]+/g,"")) : 0;
          
          // Send message to React Native
          window.ReactNativeWebView.postMessage(JSON.stringify({
            type: 'BID_ATTEMPT',
            amount: amount
          }));
        }, true);
      }
      
      // Notify load complete or anything else
      window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'LOAD_COMPLETE' }));
      
      return true; // Needed for injectedJavaScript
    })();
  `;

  // Handle messages coming from the injected Javascript inside the WebView
  const onMessage = (event: WebViewMessageEvent) => {
    try {
      const data = JSON.parse(event.nativeEvent.data);

      if (data.type === 'LOAD_COMPLETE') {
        console.log('Auction page loaded and scripts injected.');
      } else if (data.type === 'BID_ATTEMPT') {
        const attemptedAmount = data.amount;
        console.log(`User attempting to bid: $${attemptedAmount}`);

        // Validation Layer
        if (attemptedAmount > maxBidLimit) {
          Alert.alert(
            'Bid Limit Exceeded',
            `You are attempting to bid $${attemptedAmount}, but your limit is $${maxBidLimit}. Please contact your broker.`,
          );
          if (onBidWarning) onBidWarning(attemptedAmount);
        } else {
          // If allowed, we can either re-trigger the event natively inside the webview using injectJavaScript
          // or instruct the WebView to proceed.
          Alert.alert('Bid Accepted', `Placing bid for $${attemptedAmount}...`);
          if (onBidAllowed) onBidAllowed(attemptedAmount);

          // Trigger the actual form submission or the real click here
          webViewRef.current?.injectJavaScript(`
            // Bypass our custom listener and submit
            // For example, trigger the actual hidden form or API call Copart uses
            console.log("Bid authorized by app.");
          `);
        }
      }
    } catch (e) {
      console.error('Failed to parse message from WebView', e);
    }
  };

  return (
    <View style={styles.container}>
      {loading && (
        <View style={styles.loadingOverlay}>
          <ActivityIndicator size="large" color="#0000ff" />
        </View>
      )}
      <WebView
        ref={webViewRef}
        source={{
          uri: url,
          // Alternatively, inject auth headers directly if Copart supports token auth
          headers: {
            Cookie: cookies,
          },
        }}
        userAgent="Mozilla/5.0 (iPhone; CPU iPhone OS 16_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/16.6 Mobile/15E148 Safari/604.1"
        scalesPageToFit={false}
        injectedJavaScript={injectedJavaScript}
        onMessage={onMessage}
        onLoadEnd={() => setLoading(false)}
        sharedCookiesEnabled={true} // Crucial for iOS cross-origin cookies
        thirdPartyCookiesEnabled={true} // Crucial for Android cross-origin cookies
        javaScriptEnabled={true}
        domStorageEnabled={true} // Needed for modern SPAs like Copart
        style={styles.webview}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#fff',
  },
  webview: {
    flex: 1,
  },
  loadingOverlay: {
    ...StyleSheet.absoluteFillObject,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: 'rgba(255, 255, 255, 0.8)',
    zIndex: 10,
  },
});
