import type { Page } from 'puppeteer';

import { randomDelay } from './copart-delay';

export async function waitForCopartGalleryReadiness(
  page: Page,
  lotNumber: string,
  options: { requireStructuredImages?: boolean } = {},
) {
  await page
    .waitForFunction(
      (currentLotNumber: string, requireStructuredImages: boolean) => {
        const normalize = (value: unknown) =>
          String(value ?? '')
            .replace(/\s+/g, ' ')
            .trim();
        const hasGalleryAssetUrls = (value: string) => {
          const normalizedValue = value.toLowerCase();

          if (
            !normalizedValue ||
            normalizedValue.includes('copart-logo') ||
            normalizedValue.includes('cookielaw')
          ) {
            return false;
          }

          if (/_v(?:thb|ful|hrs|big)(?=\.[a-z]+(?:\?|$))/i.test(normalizedValue)) {
            return false;
          }

          return (
            normalizedValue.includes('copart') &&
            (normalizedValue.includes('/lotimages/') ||
              normalizedValue.includes('/lpp/') ||
              normalizedValue.includes('-lpp/') ||
              normalizedValue.includes('pdoc')) &&
            /\.(jpg|jpeg|png|webp)(\?|$)/i.test(normalizedValue)
          );
        };
        const angularRef = (window as any).angular;
        const candidates = [
          document.body,
          document.documentElement,
          document.querySelector('[ng-app]'),
          document.querySelector('[data-ng-app]'),
        ].filter(Boolean);
        let hasStartupRestService = false;

        for (const candidate of candidates) {
          const injector = angularRef?.element(candidate).injector?.();
          if (!injector?.get) {
            continue;
          }

          try {
            const startupRestService = injector.get('startupRestService');
            if (startupRestService?.getLotImages) {
              hasStartupRestService = true;
              if (!requireStructuredImages) {
                return true;
              }
            }

            const lotDetails = injector.get('lotDetails');
            if (lotDetails?.lotNumber === currentLotNumber) {
              if (!requireStructuredImages) {
                return true;
              }

              hasStartupRestService =
                hasStartupRestService || Boolean(startupRestService?.getLotImages);
            }

            const structuredImages = Array.isArray(lotDetails?.imageList)
              ? lotDetails.imageList
              : [];
            const structuredImageCount = structuredImages
              .map((entry: any) =>
                normalize(entry?.fullUrl || entry?.highResUrl || entry?.image360Url),
              )
              .filter((value: string) => hasGalleryAssetUrls(value)).length;

            if (structuredImageCount > 1) {
              return true;
            }
          } catch {
            // Ignore injector misses while the page bootstraps.
          }
        }

        const imageCandidates = Array.from(document.images)
          .flatMap((image) => [
            image.currentSrc,
            image.getAttribute('src'),
            image.getAttribute('data-src'),
            image.getAttribute('data-zoom-image'),
          ])
          .map((value) => normalize(value))
          .filter((value) => hasGalleryAssetUrls(value));
        const uniqueImageCount = new Set(imageCandidates).size;
        const urlLooksReady = /\/lot\/|\/Photos/i.test(location.href);
        const lotTextPresent = document.body?.innerText?.includes(currentLotNumber);

        if (requireStructuredImages) {
          return (hasStartupRestService && uniqueImageCount > 1) || uniqueImageCount > 1;
        }

        return (
          (hasStartupRestService || urlLooksReady) &&
          Boolean(lotTextPresent || uniqueImageCount > 0)
        );
      },
      { timeout: 20000 },
      lotNumber,
      options.requireStructuredImages ?? false,
    )
    .catch(() => undefined);

  await randomDelay(1200, 2200);
}
