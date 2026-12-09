export function getCopartGalleryAssetKey(imageUrl: string) {
  try {
    const url = new URL(imageUrl);
    const fileName = url.pathname.split('/').pop() ?? imageUrl;

    return fileName.replace(/_(?:v?(?:thb|ful|hrs|big))(?=\.[a-z]+(?:\?|$))/i, '');
  } catch {
    return imageUrl.replace(/_(?:v?(?:thb|ful|hrs|big))(?=\.[a-z]+(?:\?|$))/i, '');
  }
}

export function compareCopartGalleryImagePriority(candidate: string, current: string) {
  const variantRank = (value: string) => {
    if (/_(?:v)?ful(?=\.[a-z]+(?:\?|$))/i.test(value)) {
      return 0;
    }

    if (/_(?:v)?hrs(?=\.[a-z]+(?:\?|$))/i.test(value)) {
      return 1;
    }

    if (/_(?:v)?big(?=\.[a-z]+(?:\?|$))/i.test(value)) {
      return 2;
    }

    if (/_(?:v)?thb(?=\.[a-z]+(?:\?|$))/i.test(value)) {
      return 3;
    }

    return 2;
  };

  return variantRank(candidate) - variantRank(current);
}

export function normalizeCopartGalleryImages(imageUrls: string[]) {
  const preferredByAssetKey = new Map<string, string>();

  for (const imageUrl of imageUrls) {
    const assetKey = getCopartGalleryAssetKey(imageUrl);
    const currentImage = preferredByAssetKey.get(assetKey);

    if (!currentImage || compareCopartGalleryImagePriority(imageUrl, currentImage) < 0) {
      preferredByAssetKey.set(assetKey, imageUrl);
    }
  }

  return Array.from(preferredByAssetKey.values());
}
