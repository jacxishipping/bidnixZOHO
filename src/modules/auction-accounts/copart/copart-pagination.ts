import type { CopartPageSnapshot } from '../auction-accounts.service';

const COPART_PAGINATED_PAGE_KEYS = new Set(['my-bids', 'lots-won', 'sale-list']);

export function shouldContinueCopartPagination(
  targetKey: string,
  snapshot: CopartPageSnapshot,
  collectedRowCount: number,
): boolean {
  return (
    COPART_PAGINATED_PAGE_KEYS.has(targetKey) &&
    snapshot.rows.length > 0 &&
    snapshot.rowCount > collectedRowCount
  );
}

export async function advanceCopartPagination(
  page: any,
  snapshot: CopartPageSnapshot,
): Promise<boolean> {
  const result = await page.evaluate((currentSnapshot: CopartPageSnapshot) => {
    const normalize = (value: unknown) =>
      String(value ?? '')
        .replace(/\s+/g, ' ')
        .trim();
    const signature = currentSnapshot.rows
      .slice(0, 3)
      .map((row) => JSON.stringify(row.values))
      .join('|');
    const bodyText = normalize(document.body.innerText);
    const showingMatch = bodyText.match(/Showing\s+(\d+)\s+to\s+(\d+)\s+of\s+(\d+)\s+entries/i);
    const currentStart = showingMatch?.[1] ?? null;

    const isVisible = (element: Element) => {
      const htmlElement = element as HTMLElement;
      const style = window.getComputedStyle(htmlElement);
      return (
        style.display !== 'none' &&
        style.visibility !== 'hidden' &&
        htmlElement.offsetParent !== null
      );
    };

    const isDisabled = (element: Element) => {
      const htmlElement = element as HTMLElement;
      const className = normalize(htmlElement.className).toLowerCase();
      return (
        htmlElement.hasAttribute('disabled') ||
        htmlElement.getAttribute('aria-disabled') === 'true' ||
        className.includes('disabled')
      );
    };

    const candidates = Array.from(document.querySelectorAll('button, a, [role="button"], li'))
      .filter((element) => isVisible(element))
      .map((element) => {
        const htmlElement = element as HTMLElement;
        const haystack = [
          htmlElement.innerText,
          htmlElement.textContent,
          htmlElement.getAttribute('aria-label'),
          htmlElement.getAttribute('title'),
          htmlElement.getAttribute('rel'),
          htmlElement.className,
          htmlElement.id,
          htmlElement.getAttribute('data-dt-idx'),
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();

        return {
          element,
          haystack,
        };
      })
      .filter(
        ({ haystack }) =>
          haystack.includes('next') ||
          haystack.includes('paginate_button next') ||
          haystack.includes('pagination-next'),
      );

    const candidate = candidates.find(({ element }) => !isDisabled(element));
    if (!candidate) {
      return { clicked: false, currentStart, signature };
    }

    const clickable = candidate.element.matches('button, a, [role="button"]')
      ? (candidate.element as HTMLElement)
      : (candidate.element.querySelector('button, a, [role="button"]') as HTMLElement | null);

    if (!clickable || isDisabled(clickable)) {
      return { clicked: false, currentStart, signature };
    }

    clickable.click();
    return { clicked: true, currentStart, signature };
  }, snapshot);

  if (!result.clicked) {
    return false;
  }

  try {
    await page.waitForFunction(
      (previousStart: string | null, previousSignature: string) => {
        const normalize = (value: unknown) =>
          String(value ?? '')
            .replace(/\s+/g, ' ')
            .trim();
        const bodyText = normalize(document.body.innerText);
        const showingMatch = bodyText.match(/Showing\s+(\d+)\s+to\s+(\d+)\s+of\s+(\d+)\s+entries/i);
        const currentStart = showingMatch?.[1] ?? null;

        if (previousStart && currentStart && previousStart !== currentStart) {
          return true;
        }

        const currentSignature = Array.from(document.querySelectorAll('table tr'))
          .filter((row) => row.querySelectorAll('td').length > 0)
          .slice(0, 3)
          .map((row) => normalize(row.textContent))
          .join('|');

        return Boolean(currentSignature && currentSignature !== previousSignature);
      },
      { timeout: 15000 },
      result.currentStart,
      result.signature,
    );
    return true;
  } catch {
    return false;
  }
}
