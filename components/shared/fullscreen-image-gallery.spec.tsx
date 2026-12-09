import { fireEvent, render, screen, within } from '@testing-library/react';

import { FullscreenImageGallery } from './fullscreen-image-gallery';

const images = ['https://img.test/1.jpg', 'https://img.test/2.jpg', 'https://img.test/3.jpg'];
const title = 'Lot photo';
const vehicleName = '2021 Honda Accord';

function renderGallery(props: Partial<React.ComponentProps<typeof FullscreenImageGallery>> = {}) {
  return render(
    <FullscreenImageGallery images={images} title={title} vehicleName={vehicleName} {...props} />,
  );
}

function openFullscreen() {
  fireEvent.click(screen.getByText('Tap photo to open fullscreen').closest('button')!);
  return screen.getByRole('dialog', { name: `${vehicleName} image gallery` });
}

let preloadedSources: string[];

beforeEach(() => {
  preloadedSources = [];
  class MockImage {
    decoding = '';
    set src(value: string) {
      preloadedSources.push(value);
    }
    get src() {
      return preloadedSources[preloadedSources.length - 1] ?? '';
    }
  }
  Object.defineProperty(window, 'Image', { configurable: true, writable: true, value: MockImage });
});

describe('FullscreenImageGallery', () => {
  it('renders nothing without images', () => {
    const { container } = renderGallery({ images: [] });

    expect(container).toBeEmptyDOMElement();
  });

  it('shows the first image and inline thumbnails in detail variant', () => {
    renderGallery();

    expect(screen.getByRole('img', { name: title })).toHaveAttribute('src', images[0]);
    expect(screen.getByText('All lot photos')).toBeInTheDocument();
    expect(screen.getByText('3 images')).toBeInTheDocument();
    expect(screen.getByRole('img', { name: `${vehicleName} preview 2` })).toBeInTheDocument();
  });

  it('hides inline thumbnails for the card variant unless requested', () => {
    const { rerender } = renderGallery({ variant: 'card' });
    expect(screen.queryByText('All lot photos')).not.toBeInTheDocument();
    expect(screen.getByText('Open gallery')).toBeInTheDocument();

    rerender(
      <FullscreenImageGallery
        images={images}
        title={title}
        vehicleName={vehicleName}
        variant="card"
        showInlineThumbnails
      />,
    );
    expect(screen.getByText('All lot photos')).toBeInTheDocument();
  });

  it('opens fullscreen, preloads neighbours, and locks body scroll', () => {
    renderGallery();
    const dialog = openFullscreen();

    expect(within(dialog).getByText('Fullscreen Gallery')).toBeInTheDocument();
    expect(within(dialog).getByText('1 / 3')).toBeInTheDocument();
    expect(document.body.style.overflow).toBe('hidden');
    expect(preloadedSources).toEqual([images[1], images[2]]);

    fireEvent.keyDown(window, { key: 'Escape' });

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(document.body.style.overflow).toBe('');
  });

  it('closes from the close button and the backdrop but not from the content', () => {
    renderGallery();
    const dialog = openFullscreen();

    fireEvent.click(within(dialog).getByRole('img', { name: title }));
    expect(screen.getByRole('dialog')).toBeInTheDocument();

    fireEvent.click(within(dialog).getByRole('button', { name: 'Close fullscreen gallery' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    const reopened = openFullscreen();
    fireEvent.click(reopened);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('cycles through images with the arrow buttons and keyboard, wrapping around', () => {
    renderGallery();
    const dialog = openFullscreen();

    fireEvent.click(within(dialog).getByRole('button', { name: 'Show next photo' }));
    expect(within(dialog).getByText('2 / 3')).toBeInTheDocument();

    fireEvent.keyDown(window, { key: 'ArrowRight' });
    expect(within(dialog).getByText('3 / 3')).toBeInTheDocument();

    fireEvent.keyDown(window, { key: 'ArrowRight' });
    expect(within(dialog).getByText('1 / 3')).toBeInTheDocument();

    fireEvent.keyDown(window, { key: 'ArrowLeft' });
    expect(within(dialog).getByText('3 / 3')).toBeInTheDocument();
  });

  it('clamps zoom between fit and 300%', () => {
    renderGallery();
    const dialog = openFullscreen();
    const zoomIn = within(dialog).getByRole('button', { name: 'Zoom in' });

    for (let step = 0; step < 10; step += 1) {
      fireEvent.click(zoomIn);
    }
    expect(within(dialog).getByRole('button', { name: '300%' })).toBeInTheDocument();

    const zoomOut = within(dialog).getByRole('button', { name: 'Zoom out' });
    for (let step = 0; step < 10; step += 1) {
      fireEvent.click(zoomOut);
    }
    expect(within(dialog).getByRole('button', { name: 'FIT' })).toBeInTheDocument();
  });

  it('zooms with the wheel and resets with the fit control', () => {
    renderGallery();
    const dialog = openFullscreen();
    const surface = within(dialog).getByRole('img', { name: title }).parentElement!;

    fireEvent.wheel(surface, { deltaY: -100 });
    expect(within(dialog).getByRole('button', { name: '120%' })).toBeInTheDocument();

    fireEvent.wheel(surface, { deltaY: 100 });
    expect(within(dialog).getByRole('button', { name: 'FIT' })).toBeInTheDocument();
  });

  it('pinch-zooms and pans within bounds', () => {
    renderGallery();
    const dialog = openFullscreen();
    const surface = within(dialog).getByRole('img', { name: title }).parentElement!;

    fireEvent.touchStart(surface, {
      touches: [
        { clientX: 0, clientY: 0 },
        { clientX: 100, clientY: 0 },
      ],
    });
    fireEvent.touchMove(surface, {
      touches: [
        { clientX: 0, clientY: 0 },
        { clientX: 200, clientY: 0 },
      ],
    });
    expect(within(dialog).getByRole('button', { name: '200%' })).toBeInTheDocument();

    fireEvent.touchStart(surface, { touches: [{ clientX: 0, clientY: 0 }] });
    fireEvent.touchMove(surface, { touches: [{ clientX: 5000, clientY: 5000 }] });
    const transform = within(dialog).getByRole('img', { name: title }).style.transform;
    const [x, y] = (transform.match(/translate3d\(([-\d.]+)px, ([-\d.]+)px/) ?? []).slice(1);
    expect(Number(x)).toBeCloseTo(332.8);
    expect(Number(y)).toBeCloseTo(249.6);
    expect(transform).toContain('scale(2)');
  });

  it('swipes to the next photo when not zoomed', () => {
    renderGallery();
    const dialog = openFullscreen();
    const surface = within(dialog).getByRole('img', { name: title }).parentElement!;

    fireEvent.touchStart(surface, { touches: [{ clientX: 300, clientY: 100 }] });
    fireEvent.touchEnd(surface, { changedTouches: [{ clientX: 100, clientY: 110 }] });

    expect(within(dialog).getByText('2 / 3')).toBeInTheDocument();
  });

  it('selects images from the inline and fullscreen thumbnail strips', () => {
    renderGallery();

    fireEvent.click(
      screen.getByRole('img', { name: `${vehicleName} preview 3` }).closest('button')!,
    );
    const dialog = screen.getByRole('dialog');
    expect(within(dialog).getByText('3 / 3')).toBeInTheDocument();

    fireEvent.click(within(dialog).getByRole('button', { name: 'Show photo 1' }));
    expect(within(dialog).getByText('1 / 3')).toBeInTheDocument();
  });

  it('hides navigation for a single image', () => {
    renderGallery({ images: [images[0]] });
    const dialog = openFullscreen();

    expect(within(dialog).getByText('1 / 1')).toBeInTheDocument();
    expect(
      within(dialog).queryByRole('button', { name: 'Show next photo' }),
    ).not.toBeInTheDocument();
    expect(within(dialog).queryByRole('button', { name: 'Show previous photo' })).toBeNull();
    expect(within(dialog).queryByRole('button', { name: 'Show photo 1' })).not.toBeInTheDocument();
  });
});
