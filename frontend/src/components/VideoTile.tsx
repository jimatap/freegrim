import React, { useEffect, useRef } from 'react';
import { TrackEvent } from 'livekit-client';
import type { MediaVideoTrack } from '../hooks/useMediaRoom';

interface Props {
  track: MediaVideoTrack;
  mirrored?: boolean;
  style?: React.CSSProperties;
}

export const VideoTile: React.FC<Props> = ({ track, mirrored = false, style }) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);

  useEffect(() => {
    const el = videoRef.current;
    if (!el) return;

    if (track instanceof MediaStreamTrack) {
      el.srcObject = new MediaStream([track]);
      void el.play().catch(() => {});
      return () => {
        el.srcObject = null;
      };
    }

    track.attach(el);

    const onProcessorUpdate = () => {
      // LiveKit swaps the underlying MediaStreamTrack on setProcessor/stopProcessor
      // without calling play(), which can leave the <video> element paused or stale.
      track.detach(el);
      track.attach(el);
      void el.play().catch(() => {});
    };

    track.on(TrackEvent.TrackProcessorUpdate, onProcessorUpdate);
    return () => {
      track.off(TrackEvent.TrackProcessorUpdate, onProcessorUpdate);
      track.detach(el);
    };
  }, [track]);

  return (
    <video
      ref={videoRef}
      autoPlay
      playsInline
      muted
      style={{
        width: '100%',
        height: '100%',
        objectFit: 'cover',
        transform: mirrored ? 'scaleX(-1)' : undefined,
        display: 'block',
        ...style,
      }}
    />
  );
};
