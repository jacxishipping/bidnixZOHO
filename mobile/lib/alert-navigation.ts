type RouterLike = {
  push: (path: string) => void;
};

type AlertRouteData =
  | {
      id?: string;
      route?: string;
    }
  | null
  | undefined;

export function destinationLabelForAlert(type: string, data?: AlertRouteData) {
  if (data?.route === '/lot/[id]' && data.id) {
    return 'Open lot';
  }

  if (type.includes('won') || type.includes('lost')) {
    return 'Open post-sale';
  }

  return 'Open bids';
}

export function navigateFromAlert(
  router: RouterLike,
  options: { type?: string | null; data?: AlertRouteData },
) {
  if (options.data?.route === '/lot/[id]' && typeof options.data.id === 'string') {
    router.push(`/lot/${options.data.id}?source=alert`);
    return;
  }

  if (
    typeof options.type === 'string' &&
    (options.type.includes('won') || options.type.includes('lost'))
  ) {
    router.push('/(tabs)/invoices');
    return;
  }

  router.push('/(tabs)/bids');
}
