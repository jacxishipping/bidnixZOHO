import {
  compareCopartGalleryImagePriority,
  getCopartGalleryAssetKey,
  normalizeCopartGalleryImages,
} from './copart-gallery';

describe('getCopartGalleryAssetKey', () => {
  it('strips the size variant from a URL file name', () => {
    expect(getCopartGalleryAssetKey('https://cs.copart.com/v1/AUTH_1/12345_ful.jpg')).toBe(
      '12345.jpg',
    );
    expect(getCopartGalleryAssetKey('https://cs.copart.com/v1/AUTH_1/12345_vhrs.jpg')).toBe(
      '12345.jpg',
    );
  });

  it('falls back to the raw string when the value is not a URL', () => {
    expect(getCopartGalleryAssetKey('not-a-url_thb.png')).toBe('not-a-url.png');
  });
});

describe('compareCopartGalleryImagePriority', () => {
  it('ranks full above high-res above big above thumbnail', () => {
    expect(compareCopartGalleryImagePriority('a_ful.jpg', 'a_hrs.jpg')).toBeLessThan(0);
    expect(compareCopartGalleryImagePriority('a_hrs.jpg', 'a_big.jpg')).toBeLessThan(0);
    expect(compareCopartGalleryImagePriority('a_big.jpg', 'a_thb.jpg')).toBeLessThan(0);
    expect(compareCopartGalleryImagePriority('a_thb.jpg', 'a_ful.jpg')).toBeGreaterThan(0);
  });

  it('treats unknown variants as big and identical variants as equal', () => {
    expect(compareCopartGalleryImagePriority('a.jpg', 'a_big.jpg')).toBe(0);
    expect(compareCopartGalleryImagePriority('a_ful.jpg', 'a_ful.jpg')).toBe(0);
  });
});

describe('normalizeCopartGalleryImages', () => {
  it('dedupes variants by asset key keeping the highest priority image', () => {
    expect(
      normalizeCopartGalleryImages([
        'https://cs.copart.com/a_thb.jpg',
        'https://cs.copart.com/b_ful.jpg',
        'https://cs.copart.com/a_ful.jpg',
        'https://cs.copart.com/b_thb.jpg',
      ]),
    ).toEqual(['https://cs.copart.com/a_ful.jpg', 'https://cs.copart.com/b_ful.jpg']);
  });

  it('returns an empty list for no images', () => {
    expect(normalizeCopartGalleryImages([])).toEqual([]);
  });
});
