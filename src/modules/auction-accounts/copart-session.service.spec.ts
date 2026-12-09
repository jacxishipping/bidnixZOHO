import { ForbiddenException } from '@nestjs/common';
import { BidStatus } from '@prisma/client';

import { Role } from '../../common/enums/role.enum';
import { RedisCacheService } from '../../common/redis/redis-cache.service';
import { AppConfigService } from '../../config/app-config.service';
import { PrismaService } from '../../database/prisma.service';
import { ActivityService } from '../activity/activity.service';
import { NotificationsService } from '../notifications/notifications.service';

import { AuctionAccountsService } from './auction-accounts.service';
import { CopartSessionService } from './copart-session.service';
import { normalizeCopartGalleryImages } from './copart/copart-gallery';
import { resolveCopartAuctionDashboardFallbackUrl } from './copart/copart-auction-urls';
import {
  formatCookieForExtensionSchema,
  normalizeStoredCookieForPuppeteer,
} from './copart/copart-cookies';

describe('CopartSessionService', () => {
  let prisma: {
    customer: { findUnique: jest.Mock };
    broker: { findUnique: jest.Mock };
    vehicle: { findFirst: jest.Mock };
    activityEvent: { count: jest.Mock };
  };
  let auctionAccountsService: {
    getAccessibleAutomationAccount: jest.Mock;
    getAutomationAccount: jest.Mock;
    getAutomationAccountById: jest.Mock;
    updateRunMetadata: jest.Mock;
  };
  let activityService: { record: jest.Mock };
  let configService: { browserlessUrl: string; copartDashboardUrl: string };
  let copartLiveBrowserlessViewerService: {
    createSession: jest.Mock;
    hasActiveSession: jest.Mock;
    disposeSession: jest.Mock;
    navigateSession: jest.Mock;
  };
  let copartLiveProxyService: {
    createSession: jest.Mock;
    hasActiveSession: jest.Mock;
    disposeSession: jest.Mock;
  };
  let service: CopartSessionService;

  beforeEach(() => {
    prisma = {
      customer: { findUnique: jest.fn() },
      broker: { findUnique: jest.fn() },
      vehicle: { findFirst: jest.fn() },
      activityEvent: { count: jest.fn() },
    };

    auctionAccountsService = {
      getAccessibleAutomationAccount: jest.fn().mockResolvedValue({
        id: 'account-1',
        dealerId: 'dealer-1',
        platform: 'copart',
        status: 'connected',
        email: 'broker@example.com',
        password: 'secret',
      }),
      getAutomationAccount: jest.fn().mockResolvedValue({
        id: 'account-1',
        dealerId: 'dealer-1',
        platform: 'copart',
        status: 'connected',
        email: 'broker@example.com',
        password: 'secret',
      }),
      getAutomationAccountById: jest.fn().mockResolvedValue({
        id: 'account-1',
        dealerId: 'dealer-1',
        platform: 'copart',
        status: 'connected',
        email: 'broker@example.com',
        password: 'secret',
      }),
      updateRunMetadata: jest.fn().mockResolvedValue(undefined),
    };

    activityService = {
      record: jest.fn().mockResolvedValue({ id: 'activity-1' }),
    };

    configService = {
      browserlessUrl: 'ws://browserless.example.com',
      copartDashboardUrl: 'https://www.copart.com/auctionDashboard',
    };

    copartLiveBrowserlessViewerService = {
      createSession: jest.fn(),
      hasActiveSession: jest.fn().mockReturnValue(true),
      disposeSession: jest.fn().mockResolvedValue(undefined),
      navigateSession: jest.fn().mockResolvedValue(undefined),
    };

    copartLiveProxyService = {
      createSession: jest.fn().mockReturnValue('proxy-1'),
      hasActiveSession: jest.fn().mockReturnValue(true),
      disposeSession: jest.fn().mockResolvedValue(undefined),
    };

    service = new CopartSessionService(
      auctionAccountsService as unknown as AuctionAccountsService,
      configService as unknown as AppConfigService,
      {} as RedisCacheService,
      prisma as unknown as PrismaService,
      activityService as unknown as ActivityService,
      {} as NotificationsService,
      {} as never,
      copartLiveBrowserlessViewerService as any,
      copartLiveProxyService as any,
    );
  });

  it('keeps only the best resolution for each Copart gallery asset', () => {
    const images = normalizeCopartGalleryImages([
      'https://images.copart.com/lot/12345_vthb.jpg',
      'https://images.copart.com/lot/12345_vhrs.jpg',
      'https://images.copart.com/lot/12345_vful.jpg',
      'https://images.copart.com/lot/67890_thb.jpg',
      'https://images.copart.com/lot/67890_big.jpg',
    ]);

    expect(images).toEqual([
      'https://images.copart.com/lot/12345_vful.jpg',
      'https://images.copart.com/lot/67890_big.jpg',
    ]);
  });

  it('blocks customer bids above the configured policy amount', async () => {
    prisma.vehicle.findFirst.mockResolvedValue({ id: 'vehicle-1', lotNumber: 'LOT123' });
    prisma.customer.findUnique.mockResolvedValue({
      id: 'customer-1',
      dealerId: 'dealer-1',
      policy: {
        maxBidAmount: 5000,
        maxDailyBids: 3,
        allowLiveBidding: true,
      },
    });
    prisma.activityEvent.count.mockResolvedValue(1);

    const result = await service.validateMobileBidForActor(
      {
        accountId: 'account-1',
        vehicleId: 'vehicle-1',
        lotNumber: 'LOT123',
        amount: 5200,
        targetUrl: 'https://www.copart.com/lotSearchResults?free=true',
      },
      { id: 'user-1', email: 'customer@example.com', role: Role.CUSTOMER },
    );

    expect(result.allowed).toBe(false);
    expect(result.message).toContain('configured customer limit');
    expect(result.maxAllowedAmount).toBe(5000);
    expect(activityService.record).toHaveBeenCalledWith(
      expect.objectContaining({
        customerId: 'customer-1',
        title: 'Secure WebView bid blocked',
      }),
    );
  });

  it('blocks customer bids when the daily limit is exhausted', async () => {
    prisma.vehicle.findFirst.mockResolvedValue({ id: 'vehicle-1', lotNumber: 'LOT123' });
    prisma.customer.findUnique.mockResolvedValue({
      id: 'customer-1',
      dealerId: 'dealer-1',
      policy: {
        maxBidAmount: 8000,
        maxDailyBids: 2,
        allowLiveBidding: true,
      },
    });
    prisma.activityEvent.count.mockResolvedValue(2);

    const result = await service.validateMobileBidForActor(
      {
        accountId: 'account-1',
        vehicleId: 'vehicle-1',
        lotNumber: 'LOT123',
        amount: 3000,
        targetUrl: 'https://www.copart.com/lotSearchResults?free=true',
      },
      { id: 'user-1', email: 'customer@example.com', role: Role.CUSTOMER },
    );

    expect(result.allowed).toBe(false);
    expect(result.remainingDailyBids).toBe(0);
    expect(result.message).toContain('Daily live bidding limit reached');
  });

  it('allows desktop join checks without consuming the customer bid limit', async () => {
    prisma.vehicle.findFirst.mockResolvedValue({ id: 'vehicle-1', lotNumber: 'LOT123' });
    prisma.customer.findUnique.mockResolvedValue({
      id: 'customer-1',
      dealerId: 'dealer-1',
      policy: {
        maxBidAmount: 8000,
        maxDailyBids: 2,
        allowLiveBidding: true,
      },
    });

    const result = await service.validateMobileBidForActor(
      {
        accountId: 'account-1',
        vehicleId: 'vehicle-1',
        lotNumber: 'LOT123',
        amount: 0,
        targetUrl: 'https://www.copart.com/lotSearchResults?free=true',
      },
      { id: 'user-1', email: 'customer@example.com', role: Role.CUSTOMER },
    );

    expect(result.allowed).toBe(true);
    expect(result.message).toContain('Live auction join approved');
    expect(result.remainingDailyBids).toBeNull();
    expect(prisma.activityEvent.count).not.toHaveBeenCalled();
    expect(activityService.record).not.toHaveBeenCalled();
  });

  it('requires a broker profile for broker-side approval', async () => {
    prisma.vehicle.findFirst.mockResolvedValue({ id: 'vehicle-1', lotNumber: 'LOT123' });
    prisma.broker.findUnique.mockResolvedValue(null);

    await expect(
      service.validateMobileBidForActor(
        {
          accountId: 'account-1',
          vehicleId: 'vehicle-1',
          lotNumber: 'LOT123',
          amount: 3000,
          targetUrl: 'https://www.copart.com/lotSearchResults?free=true',
        },
        { id: 'user-2', email: 'broker@example.com', role: Role.BROKER },
      ),
    ).rejects.toThrow(ForbiddenException);
  });

  it('attributes a secure Copart bid to the broker who completed it', async () => {
    const close = jest.fn().mockResolvedValue(undefined);
    const createLocalBid = jest
      .spyOn(service as any, 'createOrReuseTrackedLocalBid')
      .mockResolvedValue({ bidId: 'bid-1', created: true });

    prisma.broker.findUnique.mockResolvedValue({ id: 'broker-2', dealerId: 'dealer-1' });
    prisma.vehicle.findFirst.mockResolvedValue({
      id: 'vehicle-1',
      brokerId: 'broker-1',
      customerId: 'customer-1',
      dealerId: 'dealer-1',
      lotNumber: 'LOT123',
      sourceUrl: 'https://www.copart.com/lot/LOT123',
    });
    jest.spyOn(service as any, 'createAuthenticatedSession').mockResolvedValue({
      browser: { close },
      page: {},
      usedCachedSession: true,
      cookieExpiresAt: null,
    });
    jest.spyOn(service as any, 'safeGoto').mockResolvedValue(undefined);
    jest.spyOn(service as any, 'collectAndPersistAccountSnapshot').mockResolvedValue({
      enrichedPageSnapshots: [],
      details: {
        checkedAt: '2026-07-19T00:00:00.000Z',
        currentUrl: 'https://www.copart.com/lot/LOT123',
      },
    });
    jest.spyOn(service as any, 'persistBidExecutionAudit').mockResolvedValue(undefined);

    await service.finalizeMobileBidForActor(
      {
        accountId: 'account-1',
        vehicleId: 'vehicle-1',
        lotNumber: 'LOT123',
        amount: 5000,
        targetUrl: 'https://www.copart.com/lot/LOT123',
      },
      { id: 'broker-user-2', email: 'broker2@example.com', role: Role.BROKER },
    );

    expect(createLocalBid).toHaveBeenCalledWith(
      expect.objectContaining({
        brokerId: 'broker-2',
        customerId: 'customer-1',
        status: BidStatus.submitted,
      }),
    );
    expect(close).toHaveBeenCalled();
  });

  it('links an account without collecting Copart data', async () => {
    const close = jest.fn().mockResolvedValue(undefined);
    const page = { url: jest.fn().mockReturnValue('https://www.copart.com/auctionDashboard') };
    const collectSnapshot = jest.spyOn(service as any, 'collectAndPersistAccountSnapshot');

    jest.spyOn(service as any, 'acquireSyncLock').mockResolvedValue({
      owner: 'owner-1',
      lockValue: 'lock-1',
    });
    jest.spyOn(service as any, 'startSyncLockHeartbeat').mockReturnValue(jest.fn());
    jest.spyOn(service as any, 'releaseSyncLock').mockResolvedValue(undefined);
    jest.spyOn(service as any, 'createAuthenticatedSession').mockResolvedValue({
      browser: { close },
      page,
      usedCachedSession: false,
      cookieExpiresAt: '2026-08-06T01:00:00.000Z',
    });

    await service.runForAccount(
      'account-1',
      { id: 'user-1', email: 'user@example.com', role: Role.ADMIN },
      { loginOnly: true },
    );

    expect(collectSnapshot).not.toHaveBeenCalled();
    expect(auctionAccountsService.updateRunMetadata).toHaveBeenCalledWith(
      'account-1',
      expect.objectContaining({ lastRunStatus: 'success' }),
    );
    expect(close).toHaveBeenCalled();
  });

  it('uses the canonical lot URL for live lot detail fetches', async () => {
    const close = jest.fn().mockResolvedValue(undefined);
    const page = {};

    jest.spyOn(service as any, 'createAuthenticatedSession').mockResolvedValue({
      browser: { close },
      page,
      usedCachedSession: true,
      cookieExpiresAt: null,
    });
    jest.spyOn(service as any, 'safeGoto').mockResolvedValue(undefined);
    jest.spyOn(service as any, 'waitForCopartGalleryReadiness').mockResolvedValue(undefined);
    jest.spyOn(service as any, 'extractCopartLotDetail').mockResolvedValue({
      lotNumber: '74029845',
      sourceUrl: 'https://www.copart.com/lot/74029845/Photos/example',
      year: 2014,
      make: 'TOYOTA',
      model: 'CAMRY',
      vin: '4T1BF1FK7EU000000',
      location: 'TX - DALLAS',
      titleCode: 'TX - CERTIFICATE OF TITLE',
      damage: 'Front End',
      odometer: '120,000 mi Actual',
      estimatedValue: 8500,
      auctionDate: '2026-05-01T10:00:00.000Z',
      description: 'Location: TX - DALLAS | Title: TX - CERTIFICATE OF TITLE | Damage: Front End',
      imageUrl: 'https://images.example.com/1.jpg',
      imageUrls: ['https://images.example.com/1.jpg'],
      sellerName: 'Example Seller',
      saleTitle: '2014 TOYOTA CAMRY',
      sellerHighlights: ['Run and Drive'],
    });
    jest
      .spyOn(service as any, 'collectLotDetailGalleryImages')
      .mockReturnValue(['https://images.example.com/1.jpg']);

    const result = await service.fetchLotDetail(
      'account-1',
      '74029845',
      'https://www.copart.com/lot/74029845/Photos/example',
    );

    expect((service as any).safeGoto).toHaveBeenCalledWith(
      page,
      'https://www.copart.com/lot/74029845',
      expect.objectContaining({ waitUntil: 'domcontentloaded', timeout: 60000 }),
    );
    expect(result.sourceUrl).toBe('https://www.copart.com/lot/74029845');
    expect(close).toHaveBeenCalled();
  });

  it('loads public Copart search results without an authenticated session', async () => {
    const close = jest.fn().mockResolvedValue(undefined);
    const page = {
      waitForSelector: jest.fn().mockResolvedValue(undefined),
      evaluate: jest.fn().mockResolvedValue({
        query: 'toyota',
        searchResultsLabel: '10,000+ Search results for: toyota',
        results: [
          {
            lotNumber: '74029845',
            title: '2018 TOYOTA CAMRY XSE',
            sourceUrl:
              'https://www.copart.com/lot/74029845/clean-title-2018-toyota-camry-xse-tx-houston',
            imageUrl: 'https://example.com/lot.jpg',
            location: 'TX - HOUSTON D / 4309',
            saleInfo: 'TX - HOUSTON D / 4309 | Item#: 4309 | Auction in 0D 10H 20min',
            titleType: 'Clean Title ( CT - TX )',
            damage: 'Front End Damage',
            odometer: 'Odometer 99522 (ACTUAL)',
            estimatedRetailValue: 14660,
            currentBid: 2050,
          },
        ],
      }),
    };

    jest.spyOn(service as any, 'launchBrowser').mockResolvedValue({ close });
    jest.spyOn(service as any, 'createConfiguredPage').mockResolvedValue(page);
    jest.spyOn(service as any, 'safeGoto').mockResolvedValue(undefined);

    const result = await service.searchPublicInventory('toyota', 10);

    expect((service as any).safeGoto).toHaveBeenCalledWith(
      page,
      'https://www.copart.com/lotSearchResults?free=true&query=toyota',
      expect.objectContaining({ waitUntil: 'domcontentloaded', timeout: 60000 }),
    );
    expect(page.waitForSelector).toHaveBeenCalledWith('table.p-datatable-table tbody tr, h3', {
      timeout: 20000,
    });
    expect(result.searchResultsLabel).toBe('10,000+ Search results for: toyota');
    expect(result.results[0]?.lotNumber).toBe('74029845');
    expect(close).toHaveBeenCalled();
  });

  it('reuses the authenticated target page for browserless viewer sessions', async () => {
    jest
      .spyOn(service as any, 'ensureContinuousBrowserlessViewerSession')
      .mockResolvedValue(undefined);

    const close = jest.fn().mockResolvedValue(undefined);
    const page = {
      url: jest.fn().mockReturnValue('https://www.copart.com/'),
    };

    jest.spyOn(service as any, 'createAuthenticatedSession').mockResolvedValue({
      browser: { close },
      page,
      usedCachedSession: true,
      cookieExpiresAt: null,
    });
    const safeGotoSpy = jest.spyOn(service as any, 'safeGoto').mockResolvedValue(undefined);
    jest
      .spyOn(service as any, 'resolvePreferredCopartAuctionUrl')
      .mockResolvedValue('https://www.copart.com/');
    const createSessionSpy = jest
      .spyOn((service as any).copartLiveBrowserlessViewerService, 'createSession')
      .mockResolvedValue({
        viewerSessionId: 'viewer-1',
        viewerDevtoolsPath: '/devtools/viewer-1',
        viewerWebSocketPath: '/ws/viewer-1',
        viewerFramePath: '/frame/viewer-1',
        viewerInteractionPath: '/interaction/viewer-1',
        viewerStatusPath: '/status/viewer-1',
        viewerDebuggerVersion: '1.3',
      });

    const result = await service.getBrowserlessViewerSessionForActor(
      { accountId: 'account-1', targetUrl: 'https://www.copart.com/' },
      { id: 'user-2', email: 'broker@example.com', role: Role.BROKER },
    );

    expect((service as any).createAuthenticatedSession).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'account-1' }),
      {
        requireBrowserless: true,
        targetUrl: 'https://www.copart.com/',
        linkedByUser: {
          id: 'user-2',
          email: 'broker@example.com',
        },
      },
    );
    expect(safeGotoSpy).not.toHaveBeenCalled();
    expect(createSessionSpy).toHaveBeenCalledWith(expect.objectContaining({ page }));
    expect(result.viewerSessionId).toBe('viewer-1');
    expect(close).not.toHaveBeenCalled();
  });

  it('reuses a prewarmed browserless viewer session for the same account', async () => {
    jest
      .spyOn(service as any, 'ensureContinuousBrowserlessViewerSession')
      .mockResolvedValue(undefined);

    const close = jest.fn().mockResolvedValue(undefined);
    const page = {
      url: jest.fn().mockReturnValue('https://www.copart.com/'),
    };

    const createAuthenticatedSessionSpy = jest
      .spyOn(service as any, 'createAuthenticatedSession')
      .mockResolvedValue({
        browser: { close },
        page,
        usedCachedSession: true,
        cookieExpiresAt: null,
      });
    const safeGotoSpy = jest.spyOn(service as any, 'safeGoto').mockResolvedValue(undefined);
    jest
      .spyOn(service as any, 'resolvePreferredCopartAuctionUrl')
      .mockResolvedValue('https://www.copart.com/');
    const createSessionSpy = jest
      .spyOn((service as any).copartLiveBrowserlessViewerService, 'createSession')
      .mockResolvedValue({
        viewerSessionId: 'viewer-prewarmed',
        viewerDevtoolsPath: '/devtools/viewer-prewarmed',
        viewerWebSocketPath: '/ws/viewer-prewarmed',
        viewerFramePath: '/frame/viewer-prewarmed',
        viewerInteractionPath: '/interaction/viewer-prewarmed',
        viewerStatusPath: '/status/viewer-prewarmed',
        viewerDebuggerVersion: '1.3',
      });

    const prewarmResult = await service.prewarmBrowserlessViewerSessionForActor(
      { accountId: 'account-1', targetUrl: 'https://www.copart.com/' },
      { id: 'user-2', email: 'broker@example.com', role: Role.BROKER },
    );
    const result = await service.getBrowserlessViewerSessionForActor(
      { accountId: 'account-1', targetUrl: 'https://www.copart.com/' },
      { id: 'user-2', email: 'broker@example.com', role: Role.BROKER },
    );

    expect(prewarmResult.status).toBe('warming');
    expect(createAuthenticatedSessionSpy).toHaveBeenCalledTimes(1);
    expect(createSessionSpy).toHaveBeenCalledTimes(1);
    expect(copartLiveBrowserlessViewerService.navigateSession).not.toHaveBeenCalled();
    expect(safeGotoSpy).not.toHaveBeenCalled();
    expect(result.viewerSessionId).toBe('viewer-prewarmed');
  });

  it('reuses a prewarmed mobile session for the same account', async () => {
    const page = {
      url: jest.fn().mockReturnValue('https://www.copart.com/auctionDashboard'),
      cookies: jest.fn().mockResolvedValue([
        {
          name: 'token',
          value: 'abc',
          domain: '.copart.com',
          path: '/',
          secure: true,
          httpOnly: true,
          sameSite: 'Lax',
        },
      ]),
    };

    const createAuthenticatedSessionSpy = jest
      .spyOn(service as any, 'createAuthenticatedSession')
      .mockResolvedValue({
        browser: { close: jest.fn().mockResolvedValue(undefined) },
        page,
        usedCachedSession: true,
        cookieExpiresAt: null,
      });
    jest
      .spyOn(service as any, 'resolvePreferredCopartAuctionUrl')
      .mockResolvedValue('https://www.copart.com/auctionDashboard');

    await service.prewarmMobileSessionForActor(
      { accountId: 'account-1' },
      { id: 'user-2', email: 'dealer@example.com', role: Role.DEALER },
    );

    jest.spyOn(service as any, 'ensurePrewarmedMobileSession').mockReturnValue(null);

    const result = await service.getMobileSessionForActor(
      { accountId: 'account-1' },
      { id: 'user-2', email: 'dealer@example.com', role: Role.DEALER },
    );

    expect(createAuthenticatedSessionSpy).toHaveBeenCalledTimes(1);
    expect(copartLiveProxyService.createSession).toHaveBeenCalledTimes(1);
    expect(result.proxySessionId).toBe('proxy-1');
    expect(result.loginMode).toBe('cached');
  });

  it('exports Copart cookies in browser cookie format and restores their expiry', () => {
    const persistentCookie = formatCookieForExtensionSchema({
      name: 'g2usersessionid',
      value: 'token-value',
      domain: '.copart.com',
      path: '/',
      expires: 1785220059.24,
      secure: true,
      httpOnly: true,
      sameSite: 'None',
    });
    const sessionCookie = formatCookieForExtensionSchema({
      name: 'G2JSESSIONID',
      value: 'session-value',
      domain: 'www.copart.com',
      path: '/',
      expires: -1,
      secure: true,
      httpOnly: true,
    });

    expect(persistentCookie).toEqual({
      domain: '.copart.com',
      expirationDate: 1785220059.24,
      hostOnly: false,
      httpOnly: true,
      name: 'g2usersessionid',
      path: '/',
      sameSite: 'no_restriction',
      secure: true,
      session: false,
      storeId: null,
      value: 'token-value',
    });
    expect(sessionCookie).toMatchObject({
      domain: 'www.copart.com',
      expirationDate: null,
      hostOnly: true,
      sameSite: null,
      session: true,
    });
    expect(normalizeStoredCookieForPuppeteer(persistentCookie)).toMatchObject({
      expires: 1785220059.24,
      sameSite: 'None',
    });
    expect(normalizeStoredCookieForPuppeteer(sessionCookie)).toMatchObject({
      expires: -1,
    });
  });

  it('retargets a prewarmed mobile session without creating a fresh authenticated session', async () => {
    const page = {
      url: jest.fn().mockReturnValue('https://www.copart.com/auctionDashboard'),
      cookies: jest.fn().mockResolvedValue([
        {
          name: 'token',
          value: 'abc',
          domain: '.copart.com',
          path: '/',
          secure: true,
          httpOnly: true,
          sameSite: 'Lax',
        },
      ]),
    };

    copartLiveProxyService.createSession
      .mockReturnValueOnce('proxy-prewarmed')
      .mockReturnValueOnce('proxy-retargeted');

    const createAuthenticatedSessionSpy = jest
      .spyOn(service as any, 'createAuthenticatedSession')
      .mockResolvedValue({
        browser: { close: jest.fn().mockResolvedValue(undefined) },
        page,
        usedCachedSession: true,
        cookieExpiresAt: null,
      });
    jest
      .spyOn(service as any, 'resolvePreferredCopartAuctionUrl')
      .mockResolvedValue('https://www.copart.com/auctionDashboard');

    await service.prewarmMobileSessionForActor(
      { accountId: 'account-1' },
      { id: 'user-2', email: 'dealer@example.com', role: Role.DEALER },
    );

    jest.spyOn(service as any, 'ensurePrewarmedMobileSession').mockReturnValue(null);

    const result = await service.getMobileSessionForActor(
      { accountId: 'account-1', targetUrl: 'https://www.copart.com/lot/123' },
      { id: 'user-2', email: 'dealer@example.com', role: Role.DEALER },
    );

    expect(createAuthenticatedSessionSpy).toHaveBeenCalledTimes(1);
    expect(copartLiveProxyService.createSession).toHaveBeenCalledTimes(2);
    expect(copartLiveProxyService.disposeSession).toHaveBeenCalledWith('proxy-prewarmed');
    expect(result.proxySessionId).toBe('proxy-retargeted');
    expect(result.targetUrl).toBe('https://www.copart.com/lot/123');
  });

  it('retargets a claimed prewarmed browserless viewer session before returning it', async () => {
    jest
      .spyOn(service as any, 'ensureContinuousBrowserlessViewerSession')
      .mockResolvedValue(undefined);

    const close = jest.fn().mockResolvedValue(undefined);
    const page = {
      url: jest.fn().mockReturnValue('https://www.copart.com/auctionDashboard'),
    };

    jest.spyOn(service as any, 'createAuthenticatedSession').mockResolvedValue({
      browser: { close },
      page,
      usedCachedSession: true,
      cookieExpiresAt: null,
    });
    jest
      .spyOn(service as any, 'resolvePreferredCopartAuctionUrl')
      .mockResolvedValue('https://www.copart.com/auctionDashboard');
    jest
      .spyOn((service as any).copartLiveBrowserlessViewerService, 'createSession')
      .mockResolvedValue({
        viewerSessionId: 'viewer-prewarmed',
        viewerDevtoolsPath: '/devtools/viewer-prewarmed',
        viewerWebSocketPath: '/ws/viewer-prewarmed',
        viewerFramePath: '/frame/viewer-prewarmed',
        viewerInteractionPath: '/interaction/viewer-prewarmed',
        viewerStatusPath: '/status/viewer-prewarmed',
        viewerDebuggerVersion: '1.3',
      });

    await service.prewarmBrowserlessViewerSessionForActor(
      { accountId: 'account-1' },
      { id: 'user-2', email: 'dealer@example.com', role: Role.DEALER },
    );

    const result = await service.getBrowserlessViewerSessionForActor(
      { accountId: 'account-1', targetUrl: 'https://www.copart.com/lot/123' },
      { id: 'user-2', email: 'dealer@example.com', role: Role.DEALER },
    );

    expect(copartLiveBrowserlessViewerService.navigateSession).toHaveBeenCalledWith(
      'viewer-prewarmed',
      'https://www.copart.com/lot/123',
    );
    expect(result.targetUrl).toBe('https://www.copart.com/lot/123');
    expect(result.viewerSessionId).toBe('viewer-prewarmed');
  });

  it('derives g2 auction fallback from a g2 buyer login token', () => {
    const fallbackUrl = resolveCopartAuctionDashboardFallbackUrl(
      'https://g2auction.copart.com/g2/api/v1/buyer/login/COPART881A?siteCode=&language=en',
    );

    expect(fallbackUrl).toBe(
      'https://g2auction.copart.com/g2/auctions.html?siteLanguage=en&appId=g2&auctionId=881&lane=A',
    );
  });

  it('tries g2 buyer login URL first and keeps it when navigation succeeds', async () => {
    const page = {};
    const safeGotoSpy = jest.spyOn(service as any, 'safeGoto').mockResolvedValue(undefined);

    const resolvedUrl = await (service as any).safeGotoWithAuctionDashboardFallback(
      page,
      'https://g2auction.copart.com/g2/api/v1/buyer/login/COPART881A?siteCode=&language=en',
      {
        waitUntil: 'domcontentloaded',
        timeout: 60000,
      },
    );

    expect(safeGotoSpy).toHaveBeenCalledTimes(1);
    expect(safeGotoSpy).toHaveBeenCalledWith(
      page,
      'https://g2auction.copart.com/g2/api/v1/buyer/login/COPART881A?siteCode=&language=en',
      expect.objectContaining({ waitUntil: 'domcontentloaded', timeout: 60000 }),
    );
    expect(resolvedUrl).toBe(
      'https://g2auction.copart.com/g2/api/v1/buyer/login/COPART881A?siteCode=&language=en',
    );
  });

  it('falls back to g2 auction lane URL when g2 buyer login navigation fails', async () => {
    const page = {};
    const safeGotoSpy = jest
      .spyOn(service as any, 'safeGoto')
      .mockRejectedValueOnce(new Error('login endpoint failed'))
      .mockResolvedValueOnce(undefined);

    const resolvedUrl = await (service as any).safeGotoWithAuctionDashboardFallback(
      page,
      'https://g2auction.copart.com/g2/api/v1/buyer/login/COPART881A?siteCode=&language=en',
      {
        waitUntil: 'domcontentloaded',
        timeout: 60000,
      },
    );

    expect(safeGotoSpy).toHaveBeenCalledTimes(2);
    expect(safeGotoSpy).toHaveBeenNthCalledWith(
      1,
      page,
      'https://g2auction.copart.com/g2/api/v1/buyer/login/COPART881A?siteCode=&language=en',
      expect.objectContaining({ waitUntil: 'domcontentloaded', timeout: 60000 }),
    );
    expect(safeGotoSpy).toHaveBeenNthCalledWith(
      2,
      page,
      'https://g2auction.copart.com/g2/auctions.html?siteLanguage=en&appId=g2&auctionId=881&lane=A',
      expect.objectContaining({ waitUntil: 'domcontentloaded', timeout: 60000 }),
    );
    expect(resolvedUrl).toBe(
      'https://g2auction.copart.com/g2/auctions.html?siteLanguage=en&appId=g2&auctionId=881&lane=A',
    );
  });

  it('normalizes g2 buyer login URLs to COPART{yard}{lane} token format', () => {
    const normalizedUrl = (service as any).resolveCopartWebviewTargetUrl(
      'https://g2auction.copart.com/g2/api/v1/buyer/login/copart881a?language=en',
    );

    const parsed = new URL(normalizedUrl);
    expect(parsed.origin).toBe('https://g2auction.copart.com');
    expect(parsed.pathname).toBe('/g2/api/v1/buyer/login/COPART881A');
    expect(parsed.searchParams.get('language')).toBe('en');
    expect(parsed.searchParams.get('siteCode')).toBe('');
  });
});
