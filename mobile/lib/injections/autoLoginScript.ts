/**
 * Copart Auto-Login Script
 *
 * Injected when the WebView navigates to the login page.
 * Automates the submission of credentials to the /processLogin endpoint.
 */

export function getAutoLoginScript(username: string, password: string, targetUrl?: string): string {
  return `
    (async function autoTypeAndLogin() {
      // Prevent running multiple times if already authenticated or processing
      if (window.__BM_LOGIN_PROCESSING__) return;
      window.__BM_LOGIN_PROCESSING__ = true;

      function notifyRN(type, payload) {
        if (window.ReactNativeWebView && window.ReactNativeWebView.postMessage) {
          window.ReactNativeWebView.postMessage(JSON.stringify({ type, payload }));
        }
      }

      // If we land on an error page or OIDC signin, we may need to redirect to the base login
      if (window.location.href.includes('/home/error') || window.location.href.includes('/signin-oidc')) {
        notifyRN('LOGIN_REDIRECTING', { url: window.location.href });
        // Optionally redirect: window.location.assign('https://www.copart.com/login');
      }

      // Determine correct regional domain for processing login
      let url = "https://www.copart.com/processLogin";
      if (window.location.hostname.includes('.ca')) {
        url = "https://www.copart.ca/processLogin";
      } else if (window.location.hostname.includes('.co.uk')) {
        url = "https://www.copart.co.uk/processLogin";
      } else if (window.location.hostname.includes('copartmea.com')) {
        url = "https://www.copartmea.com/processLogin";
      }

      const body = {
        username: ${JSON.stringify(username)},
        password: ${JSON.stringify(password)},
        rememberme: true,
        accountType: "0",
        accountTypeValue: "0",
      };

      notifyRN('LOGIN_ATTEMPT_START', { url });

      try {
        const response = await fetch(url, {
            method: "POST",
            headers: {
                "Content-Type": "application/json;charset=UTF-8",
                "x-requested-with": "XMLHttpRequest",
            },
            body: JSON.stringify(body),
            credentials: "include",
            redirect: "follow"
        });

        if (response.url.includes("loginAuthFailure") || response.url.includes("loginAccountLocked")) {
            notifyRN('error_detected', { reason: 'loginAuthFailure or loginAccountLocked' });
            return;
        }

        // Successfully authenticated
        notifyRN('LOGIN_SUCCESS', { nextUrl: response.url });

        // Navigate to the G2 main auction hub so the interceptor can then take over
        // The mobile app will intercept the navigation or we can just push it here
        const fallbackUrl = url.replace('www.copart', 'g2auction.copart').replace('/processLogin', '/g2/auctions.html?siteLanguage=en&appId=g2');
        const nextUrl = ${JSON.stringify(targetUrl || '')} || fallbackUrl;
        window.location.assign(nextUrl);

      } catch (error) {
        notifyRN('error_detected', { reason: 'fetch_error', detail: error.message });
      }
    })();
    true;
  `;
}
