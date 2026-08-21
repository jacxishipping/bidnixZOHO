import React, { forwardRef, useCallback, useImperativeHandle, useMemo, useRef } from 'react';

import { WebViewMessageType } from '../../hooks/useWebViewMessage';

import {
  ProxyAuctionJoinTarget,
  ProxyAuctionWebView,
  ProxyAuctionWebViewRef,
} from './ProxyAuctionWebView';

const BID_BUTTON_SELECTOR = 'button.place-bid-btn, button[data-uname="placeBidButton"]';

export type CopartBidAttempt = {
  attemptId: string;
  amount: number;
  lotNumber: string;
  currentUrl: string;
  vehicleId: string | null;
};

export type CopartConfirmedBid = Omit<CopartBidAttempt, 'attemptId'>;

export interface CopartBidAttemptControls {
  continueBid: () => boolean;
  cancelBid: () => boolean;
}

export interface CopartWebViewRef {
  continueBid: (attemptId?: string) => boolean;
  cancelBid: (attemptId?: string) => boolean;
  triggerJoin: (target?: ProxyAuctionJoinTarget) => boolean;
}

export interface CopartWebViewProps {
  initialUrl: string;
  cookies: {
    name: string;
    value: string;
    domain?: string;
    path?: string;
    secure?: boolean;
  }[];
  lotNumber?: string;
  vehicleId?: string | null;
  onBidAttempt?: (attempt: CopartBidAttempt, controls: CopartBidAttemptControls) => void;
  onBidConfirmed?: (bid: CopartConfirmedBid) => void;
  onJoinAuction?: (auctionId: string, lane: string, continueJoin: () => void) => void;
  onWebSocketMessage?: (url: string, data: string) => void;
  onError?: (error: string) => void;
  onProxySessionExpired?: () => boolean | void;
  blockedWsEvents?: string[];
  messageHandlers?: Partial<Record<WebViewMessageType, (payload: any) => void>>;
}

const INJECTED_JS_SPY = `
  (function() {
    if (window.CopartSpyInjected) return;
    window.CopartSpyInjected = true;

    function notifyReactNative(type, payload) {
      if (window.ReactNativeWebView && window.ReactNativeWebView.postMessage) {
        window.ReactNativeWebView.postMessage(JSON.stringify({ type: type, payload: payload }));
      }
    }

    function normalizeText(value) {
      return String(value || '').replace(/\s+/g, ' ').trim();
    }

    function createAttemptId() {
      return 'bid-' + Date.now() + '-' + Math.random().toString(36).slice(2, 8);
    }

    function getBidContext() {
      return window.__JXB_BID_CONTEXT__ || {};
    }

    function extractLotNumber() {
      var context = getBidContext();
      if (context.lotNumber) {
        return normalizeText(context.lotNumber);
      }

      var urlMatch = window.location.href.match(/(?:\/lot\/|[?&]lotNumber=)(\d{6,})/i);
      if (urlMatch) {
        return urlMatch[1];
      }

      var lotText = normalizeText(document.body ? document.body.innerText : '');
      var lotMatch = lotText.match(/lot\s*#?\s*(\d{6,})/i);
      if (lotMatch) {
        return lotMatch[1];
      }

      return 'UNKNOWN';
    }

    function findPendingButton(attemptId) {
      var buttons = document.querySelectorAll('${BID_BUTTON_SELECTOR}');
      for (var index = 0; index < buttons.length; index += 1) {
        var button = buttons[index];
        if (!attemptId || button.dataset.jxbPendingAttemptId === attemptId) {
          return button;
        }
      }

      return null;
    }

    function attachSpy(button) {
      if (!button || button.dataset.spyAttached) {
        return;
      }

      button.dataset.spyAttached = 'true';

      button.addEventListener('click', function(event) {
        if (button.dataset.jxbBidApproved === 'true') {
          delete button.dataset.jxbBidApproved;
          delete button.dataset.jxbPendingAttemptId;
          window.__JXB_PENDING_BID_ATTEMPT__ = null;
          return;
        }

        event.preventDefault();
        event.stopPropagation();
        if (typeof event.stopImmediatePropagation === 'function') {
          event.stopImmediatePropagation();
        }

        var amountEl = document.querySelector('.current-bid-amount, [data-uname="bidAmount"]');
        var amountText = amountEl ? amountEl.textContent || amountEl.innerText || '' : '';
        var amountExtracted = amountText ? parseFloat(amountText.replace(/[^0-9.]/g, '')) : 0;
        var context = getBidContext();
        var attemptId = createAttemptId();

        button.dataset.jxbPendingAttemptId = attemptId;
        window.__JXB_PENDING_BID_ATTEMPT__ = {
          attemptId: attemptId,
          amount: amountExtracted,
          lotNumber: extractLotNumber(),
          currentUrl: window.location.href,
          vehicleId: context.vehicleId || null,
        };

        notifyReactNative('BID_ATTEMPT_BLOCKED', {
          attemptId: attemptId,
          amount: amountExtracted,
          lotNumber: extractLotNumber(),
          currentUrl: window.location.href,
          vehicleId: context.vehicleId || null,
        });

        return false;
      }, true);
    }

    window.__JXB_CONTINUE_BLOCKED_BID__ = function(attemptId) {
      var button = findPendingButton(attemptId);
      if (!button) {
        return false;
      }

      button.dataset.jxbBidApproved = 'true';
      window.__JXB_APPROVED_BID_ATTEMPT__ = window.__JXB_PENDING_BID_ATTEMPT__;
      button.click();
      return true;
    };

    window.__JXB_CANCEL_BLOCKED_BID__ = function(attemptId) {
      var button = findPendingButton(attemptId);
      if (button) {
        delete button.dataset.jxbPendingAttemptId;
      }

      window.__JXB_PENDING_BID_ATTEMPT__ = null;
      return !!button;
    };

    function notifyConfirmedBid() {
      var attempt = window.__JXB_APPROVED_BID_ATTEMPT__;
      if (!attempt || attempt.confirmed) {
        return;
      }

      var pageText = normalizeText(document.body ? document.body.innerText : '').toLowerCase();
      var confirmed = /bid (?:has been )?(?:placed|submitted|accepted|confirmed)|you are (?:the )?high bidder/.test(pageText);

      if (!confirmed) {
        return;
      }

      attempt.confirmed = true;
      notifyReactNative('BID_CONFIRMED', attempt);
    }

    var observer = new MutationObserver(function() {
      var bidButtons = document.querySelectorAll('${BID_BUTTON_SELECTOR}');
      Array.prototype.forEach.call(bidButtons, attachSpy);
      notifyConfirmedBid();
    });

    function observeButtons() {
      if (!document.body) {
        window.requestAnimationFrame(observeButtons);
        return;
      }

      observer.observe(document.body, { childList: true, subtree: true });

  var initialButtons = document.querySelectorAll('${BID_BUTTON_SELECTOR}');
      Array.prototype.forEach.call(initialButtons, attachSpy);

      notifyReactNative('SPY_READY', {});
      window.setInterval(notifyConfirmedBid, 1000);
    }

    observeButtons();
  })();
  true;
`;

export const CopartWebView = forwardRef<CopartWebViewRef, CopartWebViewProps>(
  function CopartWebView(
    {
      initialUrl,
      cookies,
      lotNumber,
      vehicleId,
      onBidAttempt,
      onBidConfirmed,
      onJoinAuction,
      onWebSocketMessage,
      onError,
      onProxySessionExpired,
      blockedWsEvents,
      messageHandlers,
    },
    ref,
  ) {
    const proxyAuctionWebViewRef = useRef<ProxyAuctionWebViewRef>(null);

    const continueBid = useCallback((attemptId?: string) => {
      if (!proxyAuctionWebViewRef.current) {
        return false;
      }

      proxyAuctionWebViewRef.current.injectJavaScript(`
      (function() {
        if (typeof window.__JXB_CONTINUE_BLOCKED_BID__ === 'function') {
          window.__JXB_CONTINUE_BLOCKED_BID__(${attemptId ? JSON.stringify(attemptId) : 'undefined'});
        }
        true;
      })();
    `);

      return true;
    }, []);

    const cancelBid = useCallback((attemptId?: string) => {
      if (!proxyAuctionWebViewRef.current) {
        return false;
      }

      proxyAuctionWebViewRef.current.injectJavaScript(`
      (function() {
        if (typeof window.__JXB_CANCEL_BLOCKED_BID__ === 'function') {
          window.__JXB_CANCEL_BLOCKED_BID__(${attemptId ? JSON.stringify(attemptId) : 'undefined'});
        }
        true;
      })();
    `);

      return true;
    }, []);

    useImperativeHandle(
      ref,
      () => ({
        continueBid,
        cancelBid,
        triggerJoin: (target) => {
          if (!proxyAuctionWebViewRef.current) {
            return false;
          }

          proxyAuctionWebViewRef.current.triggerJoin(target);
          return true;
        },
      }),
      [cancelBid, continueBid],
    );

    const bidContextInjection = useMemo(
      () => `
      window.__JXB_BID_CONTEXT__ = {
        lotNumber: ${JSON.stringify(lotNumber || '')},
        vehicleId: ${JSON.stringify(vehicleId || '')}
      };
    `,
      [lotNumber, vehicleId],
    );

    const builtInHandlers = useMemo(
      () => ({
        SPY_READY: () => {
          console.log('[CopartWebView] Spy script successfully injected and running.');
        },
        BID_ATTEMPT_BLOCKED: (payload: any) => {
          const attempt: CopartBidAttempt = {
            attemptId: typeof payload?.attemptId === 'string' ? payload.attemptId : '',
            amount: Number(payload?.amount ?? 0),
            lotNumber:
              typeof payload?.lotNumber === 'string' && payload.lotNumber.trim()
                ? payload.lotNumber.trim()
                : lotNumber || 'UNKNOWN',
            currentUrl:
              typeof payload?.currentUrl === 'string' && payload.currentUrl.trim()
                ? payload.currentUrl
                : initialUrl,
            vehicleId:
              typeof payload?.vehicleId === 'string' && payload.vehicleId.trim()
                ? payload.vehicleId
                : vehicleId || null,
          };

          console.log('[CopartWebView] Intercepted Bid Attempt:', attempt);
          if (onBidAttempt) {
            onBidAttempt(attempt, {
              continueBid: () => continueBid(attempt.attemptId),
              cancelBid: () => cancelBid(attempt.attemptId),
            });
          }
        },
        BID_CONFIRMED: (payload: any) => {
          const amount = Number(payload?.amount ?? 0);
          const confirmedBid: CopartConfirmedBid = {
            amount,
            lotNumber:
              typeof payload?.lotNumber === 'string' && payload.lotNumber.trim()
                ? payload.lotNumber.trim()
                : lotNumber || 'UNKNOWN',
            currentUrl:
              typeof payload?.currentUrl === 'string' && payload.currentUrl.trim()
                ? payload.currentUrl
                : initialUrl,
            vehicleId:
              typeof payload?.vehicleId === 'string' && payload.vehicleId.trim()
                ? payload.vehicleId
                : vehicleId || null,
          };

          if (amount > 0) {
            onBidConfirmed?.(confirmedBid);
          }
        },
      }),
      [cancelBid, continueBid, initialUrl, lotNumber, onBidAttempt, onBidConfirmed, vehicleId],
    );

    const mergedMessageHandlers = useMemo(() => {
      if (!messageHandlers) {
        return builtInHandlers;
      }

      const handlers: Partial<Record<WebViewMessageType, (payload: any) => void>> = {
        ...messageHandlers,
      };

      (Object.entries(builtInHandlers) as [WebViewMessageType, (payload: any) => void][]).forEach(
        ([type, builtInHandler]) => {
          const customHandler = messageHandlers[type];
          handlers[type] = (payload) => {
            builtInHandler(payload);
            customHandler?.(payload);
          };
        },
      );

      return handlers;
    }, [builtInHandlers, messageHandlers]);

    return (
      <ProxyAuctionWebView
        ref={proxyAuctionWebViewRef}
        url={initialUrl}
        cookies={cookies}
        extraInjectedScript={`${bidContextInjection}\n${INJECTED_JS_SPY}`}
        onJoinAuction={onJoinAuction}
        onWebSocketMessage={onWebSocketMessage}
        messageHandlers={mergedMessageHandlers}
        onError={onError}
        onProxySessionExpired={onProxySessionExpired}
        blockedWsEvents={blockedWsEvents}
      />
    );
  },
);

CopartWebView.displayName = 'CopartWebView';
