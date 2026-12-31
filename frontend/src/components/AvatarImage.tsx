import React, { useEffect, useState } from 'react';
import { useDisableGifAnimations } from '../avatarMotion';
import { isBaseAvatarUrl } from '../baseAvatars';

// Cache frozen first-frame data URLs per source URL so re-renders across seats are instant.
const firstFrameCache = new Map<string, string>();
const pendingExtractions = new Map<string, Promise<string | null>>();

function extractFirstFrame(src: string): Promise<string | null> {
  const cached = firstFrameCache.get(src);
  if (cached) return Promise.resolve(cached);

  const inflight = pendingExtractions.get(src);
  if (inflight) return inflight;

  const task = new Promise<string | null>((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      try {
        const w = img.naturalWidth || img.width;
        const h = img.naturalHeight || img.height;
        if (!w || !h) {
          resolve(null);
          return;
        }
        const maxSide = 256;
        const scale = Math.min(1, maxSide / Math.max(w, h));
        const cw = Math.max(1, Math.round(w * scale));
        const ch = Math.max(1, Math.round(h * scale));
        const canvas = document.createElement('canvas');
        canvas.width = cw;
        canvas.height = ch;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(null);
          return;
        }
        ctx.drawImage(img, 0, 0, cw, ch);
        const dataUrl = canvas.toDataURL('image/png');
        firstFrameCache.set(src, dataUrl);
        resolve(dataUrl);
      } catch {
        resolve(null);
      }
    };
    img.onerror = () => resolve(null);
    img.src = src;
  }).finally(() => {
    pendingExtractions.delete(src);
  });

  pendingExtractions.set(src, task);
  return task;
}

interface Props extends React.ImgHTMLAttributes<HTMLImageElement> {
  src: string;
  /** Optional override (used inside Preferences modal live preview before saving). */
  freezeOverride?: boolean;
}

/**
 * Renders a user portrait image. When "Disable GIF Animations" is enabled,
 * custom/hosted portraits are drawn once onto a canvas and displayed as their
 * static first frame instead of animating.
 */
export const AvatarImage: React.FC<Props> = ({ src, freezeOverride, ...rest }) => {
  const globalDisabled = useDisableGifAnimations();
  const shouldFreeze = (freezeOverride ?? globalDisabled) && Boolean(src) && !isBaseAvatarUrl(src);
  const [frozenUrl, setFrozenUrl] = useState<string | null>(() =>
    shouldFreeze ? firstFrameCache.get(src) ?? null : null
  );

  useEffect(() => {
    if (!shouldFreeze) {
      setFrozenUrl(null);
      return;
    }
    const cached = firstFrameCache.get(src);
    if (cached) {
      setFrozenUrl(cached);
      return;
    }
    let cancelled = false;
    void extractFirstFrame(src).then((result) => {
      if (!cancelled) {
        setFrozenUrl(result);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [src, shouldFreeze]);

  const effectiveSrc = shouldFreeze ? frozenUrl || src : src;
  return <img {...rest} src={effectiveSrc} />;
};
