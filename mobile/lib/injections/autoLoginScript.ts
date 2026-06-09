/**
 * Copart Auto-Login Script
 *
 * Injected when the WebView navigates to the login page.
 * Automates the submission of credentials to the /processLogin endpoint.
 */

export function getAutoLoginScript(
  username: string,
  password: string,
  targetUrl?: string,
  region?: 'us' | 'ca' | 'uk' | 'mea',
): string {
  return `
    (async function autoTypeAndLogin() {
      // Prevent running multiple times if already authenticated or processing
      if (window.__BM_LOGIN_PROCESSING__) return;
      window.__BM_LOGIN_PROCESSING__ = true;

      var requestedRegion = ${JSON.stringify(region || '')};
      var requestedNextUrl = ${JSON.stringify(targetUrl || '')};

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

      function resolveRegion() {
        if (requestedRegion) {
          return requestedRegion;
        }

        if (window.location.hostname.includes('.ca')) {
          return 'ca';
        }

        if (window.location.hostname.includes('.co.uk')) {
          return 'uk';
        }

        if (window.location.hostname.includes('copartmea.com')) {
          return 'mea';
        }

        return 'us';
      }

      function resolveLoginUrl() {
        switch (resolveRegion()) {
          case 'ca':
            return 'https://www.copart.ca/processLogin';
          case 'uk':
            return 'https://www.copart.co.uk/processLogin';
          case 'mea':
            return 'https://www.copartmea.com/processLogin';
          default:
            return 'https://www.copart.com/processLogin';
        }
      }

      let url = resolveLoginUrl();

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
        notifyRN('LOGIN_SUCCESS', { nextUrl: requestedNextUrl || response.url });

      } catch (error) {
        notifyRN('error_detected', { reason: 'fetch_error', detail: error.message });
      }
    })();
    true;
  `;
}
