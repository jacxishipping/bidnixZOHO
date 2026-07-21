'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Expand, Minus, Plus, X } from 'lucide-react';
import { cn } from '@/lib/utils';

type FullscreenImageGalleryProps = {
  images: string[];
  title: string;
  vehicleName: string;
  variant?: 'detail' | 'card';
  className?: string;
  previewClassName?: string;
  imageClassName?: string;
  showInlineThumbnails?: boolean;
};

type Point = {
  x: number;
  y: number;
};

const MIN_ZOOM = 1;
const MAX_ZOOM = 3;
const DOUBLE_TAP_MS = 260;
const SWIPE_DISTANCE_PX = 50;
const PRELOAD_RADIUS = 2;

function clamp(value: number, min: number, max: number) {
  return Math.min(Math.max(value, min), max);
}

function getTouchDistance(touches: React.TouchList) {
  if (touches.length < 2) {
    return 0;
  }

  const [firstTouch, secondTouch] = [touches[0], touches[1]];
  return Math.hypot(
    secondTouch.clientX - firstTouch.clientX,
    secondTouch.clientY - firstTouch.clientY,
  );
}

export function FullscreenImageGallery({
  images,
  title,
  vehicleName,
  variant = 'detail',
  className,
  previewClassName,
  imageClassName,
  showInlineThumbnails,
}: FullscreenImageGalleryProps) {
  const [selectedImage, setSelectedImage] = useState<string | null>(images[0] ?? null);
  const [isFullscreenOpen, setIsFullscreenOpen] = useState(false);
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState<Point>({ x: 0, y: 0 });
  const preloadedImagesRef = useRef<Set<string>>(new Set());
  const swipeStartRef = useRef<{ x: number; y: number; time: number } | null>(null);
  const panStartRef = useRef<{ x: number; y: number; originX: number; originY: number } | null>(
    null,
  );
  const pinchStartRef = useRef<{ distance: number; zoom: number } | null>(null);
  const lastTapAtRef = useRef(0);

  const resetZoom = () => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
  };

  const clampPan = (nextPan: Point, nextZoom: number) => {
    if (nextZoom <= 1) {
      return { x: 0, y: 0 };
    }

    const viewportWidth = typeof window === 'undefined' ? 1200 : window.innerWidth;
    const viewportHeight = typeof window === 'undefined' ? 800 : window.innerHeight;
    const maxX = ((viewportWidth * (nextZoom - 1)) / 2) * 0.65;
    const maxY = ((viewportHeight * (nextZoom - 1)) / 2) * 0.65;

    return {
      x: clamp(nextPan.x, -maxX, maxX),
      y: clamp(nextPan.y, -maxY, maxY),
    };
  };

  const updateZoom = (nextZoom: number) => {
    const clampedZoom = clamp(nextZoom, MIN_ZOOM, MAX_ZOOM);
    setZoom(clampedZoom);
    setPan((currentPan) => clampPan(currentPan, clampedZoom));
  };

  useEffect(() => {
    setSelectedImage((currentImage) => {
      if (currentImage && images.includes(currentImage)) {
        return currentImage;
      }

      return images[0] ?? null;
    });
    resetZoom();
  }, [images]);

  const activeImage = selectedImage ?? images[0] ?? null;
  const activeIndex = activeImage ? images.indexOf(activeImage) : -1;
  const hasMultipleImages = images.length > 1;
  const activeImageNumber = activeIndex >= 0 ? activeIndex + 1 : 1;
  const shouldShowInlineThumbnails = showInlineThumbnails ?? variant === 'detail';

  useEffect(() => {
    if (
      typeof window === 'undefined' ||
      !isFullscreenOpen ||
      images.length < 2 ||
      activeIndex < 0
    ) {
      return;
    }

    const adjacentIndexes = new Set<number>();

    for (let offset = 1; offset <= Math.min(PRELOAD_RADIUS, images.length - 1); offset += 1) {
      adjacentIndexes.add((activeIndex + offset) % images.length);
      adjacentIndexes.add((activeIndex - offset + images.length) % images.length);
    }

    adjacentIndexes.forEach((index) => {
      const imageUrl = images[index];

      if (!imageUrl || preloadedImagesRef.current.has(imageUrl)) {
        return;
      }

      const preloadImage = new window.Image();
      preloadImage.decoding = 'async';
      preloadImage.src = imageUrl;
      preloadedImagesRef.current.add(imageUrl);
    });
  }, [activeIndex, images, isFullscreenOpen]);

  const selectImage = (imageUrl: string, openFullscreen = false) => {
    setSelectedImage(imageUrl);
    resetZoom();
    if (openFullscreen) {
      setIsFullscreenOpen(true);
    }
  };

  const openFullscreen = () => {
    resetZoom();
    setIsFullscreenOpen(true);
  };

  const closeFullscreen = () => {
    setIsFullscreenOpen(false);
    resetZoom();
  };

  const moveSelection = (delta: number) => {
    if (!hasMultipleImages || images.length === 0) {
      return;
    }

    const startIndex = activeIndex >= 0 ? activeIndex : 0;
    const nextIndex = (startIndex + delta + images.length) % images.length;
    const nextImage = images[nextIndex] ?? null;
    setSelectedImage(nextImage);
    resetZoom();
  };

  useEffect(() => {
    if (!isFullscreenOpen) {
      return;
    }

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        closeFullscreen();
        return;
      }

      if (event.key === 'ArrowRight') {
        event.preventDefault();
        moveSelection(1);
      }

      if (event.key === 'ArrowLeft') {
        event.preventDefault();
        moveSelection(-1);
      }

      if (event.key === '+' || event.key === '=') {
        event.preventDefault();
        updateZoom(zoom + 0.35);
      }

      if (event.key === '-' || event.key === '_') {
        event.preventDefault();
        updateZoom(zoom - 0.35);
      }

      if (event.key === '0') {
        event.preventDefault();
        resetZoom();
      }
    };

    window.addEventListener('keydown', handleKeyDown);

    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isFullscreenOpen, activeIndex, images, hasMultipleImages, zoom]);

  const handleWheel = (event: React.WheelEvent<HTMLDivElement>) => {
    event.preventDefault();
    const delta = event.deltaY < 0 ? 0.2 : -0.2;
    updateZoom(zoom + delta);
  };

  const handleTouchStart = (event: React.TouchEvent<HTMLDivElement>) => {
    if (event.touches.length === 2) {
      pinchStartRef.current = {
        distance: getTouchDistance(event.touches),
        zoom,
      };
      panStartRef.current = null;
      swipeStartRef.current = null;
      return;
    }

    if (event.touches.length !== 1) {
      return;
    }

    const touch = event.touches[0];
    const now = Date.now();

    if (now - lastTapAtRef.current < DOUBLE_TAP_MS) {
      event.preventDefault();
      if (zoom > 1) {
        resetZoom();
      } else {
        updateZoom(2);
      }
      lastTapAtRef.current = 0;
      return;
    }

    lastTapAtRef.current = now;

    if (zoom > 1) {
      panStartRef.current = {
        x: touch.clientX,
        y: touch.clientY,
        originX: pan.x,
        originY: pan.y,
      };
      swipeStartRef.current = null;
      return;
    }

    swipeStartRef.current = {
      x: touch.clientX,
      y: touch.clientY,
      time: now,
    };
  };

  const handleTouchMove = (event: React.TouchEvent<HTMLDivElement>) => {
    if (event.touches.length === 2 && pinchStartRef.current) {
      event.preventDefault();
      const distance = getTouchDistance(event.touches);
      const ratio = distance / Math.max(pinchStartRef.current.distance, 1);
      updateZoom(pinchStartRef.current.zoom * ratio);
      return;
    }

    if (event.touches.length === 1 && zoom > 1 && panStartRef.current) {
      event.preventDefault();
      const touch = event.touches[0];
      const nextPan = {
        x: panStartRef.current.originX + (touch.clientX - panStartRef.current.x),
        y: panStartRef.current.originY + (touch.clientY - panStartRef.current.y),
      };
      setPan(clampPan(nextPan, zoom));
    }
  };

  const handleTouchEnd = (event: React.TouchEvent<HTMLDivElement>) => {
    if (event.touches.length < 2) {
      pinchStartRef.current = null;
    }

    if (event.touches.length === 0) {
      panStartRef.current = null;
    }

    if (zoom > 1 || !swipeStartRef.current || event.changedTouches.length === 0) {
      if (event.touches.length === 0) {
        swipeStartRef.current = null;
      }
      return;
    }

    const touch = event.changedTouches[0];
    const deltaX = touch.clientX - swipeStartRef.current.x;
    const deltaY = touch.clientY - swipeStartRef.current.y;
    const duration = Date.now() - swipeStartRef.current.time;

    if (
      Math.abs(deltaX) >= SWIPE_DISTANCE_PX &&
      Math.abs(deltaX) > Math.abs(deltaY) &&
      duration < 700
    ) {
      moveSelection(deltaX < 0 ? 1 : -1);
    }

    swipeStartRef.current = null;
  };

  const fullscreenMeta = useMemo(
    () => `${activeImageNumber} / ${Math.max(images.length, 1)}`,
    [activeImageNumber, images.length],
  );

  if (!activeImage) {
    return null;
  }

  return (
    <>
      <div className={cn(variant === 'detail' ? 'space-y-4 p-4 sm:p-5' : 'space-y-3', className)}>
        <button
          type="button"
          onClick={openFullscreen}
          className={cn(
            'group relative block w-full overflow-hidden bg-background text-left',
            variant === 'detail'
              ? 'rounded-xl border border-border'
              : 'rounded-lg border border-border',
            previewClassName,
          )}
        >
          <img
            src={activeImage}
            alt={title}
            className={cn(
              'w-full object-cover transition duration-300 group-hover:scale-[1.02]',
              variant === 'detail' ? 'h-72 sm:h-96' : 'aspect-[16/10]',
              imageClassName,
            )}
          />
          <span className="pointer-events-none absolute inset-x-0 bottom-0 flex items-center justify-between gap-3 bg-gradient-to-t from-black/80 via-black/20 to-transparent px-4 py-4 text-sm text-white">
            <span>{variant === 'detail' ? 'Tap photo to open fullscreen' : 'Open gallery'}</span>
            <span className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-black/35 px-3 py-1.5 text-xs font-medium uppercase tracking-[0.18em] text-white/90">
              <Expand size={14} />
              {fullscreenMeta}
            </span>
          </span>
        </button>

        {hasMultipleImages && shouldShowInlineThumbnails ? (
          <div className="space-y-2">
            <div className="flex items-center justify-between text-sm text-textSecondary">
              <p>All lot photos</p>
              <p>{images.length} images</p>
            </div>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-5">
              {images.map((imageUrl, index) => {
                const isSelected = imageUrl === activeImage;

                return (
                  <button
                    key={`${imageUrl}-${index}`}
                    type="button"
                    onClick={() => selectImage(imageUrl, true)}
                    className={`overflow-hidden rounded-lg border bg-background text-left transition ${isSelected ? 'border-gold ring-1 ring-gold/50' : 'border-border hover:border-gold/60'}`}
                  >
                    <img
                      src={imageUrl}
                      alt={`${vehicleName} preview ${index + 1}`}
                      className="h-24 w-full object-cover"
                    />
                  </button>
                );
              })}
            </div>
          </div>
        ) : null}
      </div>

      {isFullscreenOpen ? (
        <div
          className="fixed inset-0 z-[100] bg-black/95 px-3 py-3 sm:px-6 sm:py-6"
          role="dialog"
          aria-modal="true"
          aria-label={`${vehicleName} image gallery`}
          onClick={closeFullscreen}
        >
          <div
            className="mx-auto flex h-full max-w-7xl flex-col gap-4"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-4 text-white">
              <div>
                <p className="text-xs font-semibold uppercase tracking-[0.24em] text-white/60">
                  Fullscreen Gallery
                </p>
                <h2 className="mt-1 text-lg font-semibold sm:text-xl">{vehicleName}</h2>
                <p className="mt-1 text-sm text-white/70">{fullscreenMeta}</p>
                <p className="mt-1 text-xs text-white/50">
                  Swipe to change photos. Pinch, double tap, or use + and - to zoom.
                </p>
              </div>
              <button
                type="button"
                onClick={closeFullscreen}
                className="inline-flex h-11 w-11 items-center justify-center rounded-full border border-white/15 bg-white/5 text-white transition hover:bg-white/10"
                aria-label="Close fullscreen gallery"
              >
                <X size={20} />
              </button>
            </div>

            <div className="relative flex min-h-0 flex-1 items-center justify-center overflow-hidden rounded-2xl border border-white/10 bg-black/40">
              {hasMultipleImages ? (
                <button
                  type="button"
                  onClick={() => moveSelection(-1)}
                  className="absolute left-3 top-1/2 z-10 inline-flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full border border-white/15 bg-black/45 text-white transition hover:bg-black/65 sm:left-5"
                  aria-label="Show previous photo"
                >
                  <ChevronLeft size={22} />
                </button>
              ) : null}

              <div
                className="flex h-full w-full items-center justify-center overflow-hidden"
                onWheel={handleWheel}
                onTouchStart={handleTouchStart}
                onTouchMove={handleTouchMove}
                onTouchEnd={handleTouchEnd}
                style={{ touchAction: 'none' }}
              >
                <img
                  src={activeImage}
                  alt={title}
                  className="max-h-full max-w-full object-contain transition-transform duration-150"
                  style={{ transform: `translate3d(${pan.x}px, ${pan.y}px, 0) scale(${zoom})` }}
                />
              </div>

              {hasMultipleImages ? (
                <button
                  type="button"
                  onClick={() => moveSelection(1)}
                  className="absolute right-3 top-1/2 z-10 inline-flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full border border-white/15 bg-black/45 text-white transition hover:bg-black/65 sm:right-5"
                  aria-label="Show next photo"
                >
                  <ChevronRight size={22} />
                </button>
              ) : null}

              <div className="absolute bottom-3 left-1/2 z-10 flex -translate-x-1/2 items-center gap-2 rounded-full border border-white/10 bg-black/55 px-2 py-2 text-white shadow-lg backdrop-blur-sm">
                <button
                  type="button"
                  onClick={() => updateZoom(zoom - 0.35)}
                  className="inline-flex h-9 w-9 items-center justify-center rounded-full bg-white/10 transition hover:bg-white/20"
                  aria-label="Zoom out"
                >
                  <Minus size={16} />
                </button>
                <button
                  type="button"
                  onClick={resetZoom}
                  className="rounded-full bg-white/10 px-3 py-2 text-xs font-medium tracking-[0.16em] text-white/85 transition hover:bg-white/20"
                >
                  {zoom === 1 ? 'FIT' : `${Math.round(zoom * 100)}%`}
                </button>
                <button
                  type="button"
                  onClick={() => updateZoom(zoom + 0.35)}
                  className="inline-flex h-9 w-9 items-center justify-center rounded-full bg-white/10 transition hover:bg-white/20"
                  aria-label="Zoom in"
                >
                  <Plus size={16} />
                </button>
              </div>
            </div>

            {hasMultipleImages ? (
              <div className="overflow-x-auto pb-1">
                <div className="flex min-w-max gap-3">
                  {images.map((imageUrl, index) => {
                    const isSelected = imageUrl === activeImage;

                    return (
                      <button
                        key={`fullscreen-${imageUrl}-${index}`}
                        type="button"
                        onClick={() => selectImage(imageUrl)}
                        className={`overflow-hidden rounded-xl border transition ${isSelected ? 'border-gold ring-2 ring-gold/50' : 'border-white/10 hover:border-white/40'}`}
                        aria-label={`Show photo ${index + 1}`}
                      >
                        <img
                          src={imageUrl}
                          alt={`${vehicleName} fullscreen preview ${index + 1}`}
                          className="h-20 w-32 object-cover sm:h-24 sm:w-40"
                        />
                      </button>
                    );
                  })}
                </div>
              </div>
            ) : null}
          </div>
        </div>
      ) : null}
    </>
  );
}
