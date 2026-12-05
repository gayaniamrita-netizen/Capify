import React, { useState } from 'react';
import { Film } from 'lucide-react';
import type { MediaAsset } from '../constants/mediaAssets';

interface OptimizedImageProps {
  asset: MediaAsset;
  className?: string;
  imgClassName?: string;
  eager?: boolean;
  sizes?: string;
  decorative?: boolean;
  altOverride?: string;
}

export const OptimizedImage: React.FC<OptimizedImageProps> = ({
  asset,
  className = '',
  imgClassName = '',
  eager = false,
  sizes,
  decorative = false,
  altOverride,
}) => {
  const [failed, setFailed] = useState(false);

  if (failed) {
    return (
      <div
        className={`relative overflow-hidden bg-gradient-to-br from-zinc-800 via-zinc-900 to-black flex items-center justify-center ${className}`}
        aria-hidden={decorative || undefined}
      >
        <Film className="w-6 h-6 text-[#c8f53b]/50" />
      </div>
    );
  }

  return (
    <picture className={`block ${className}`}>
      <source srcSet={asset.webp} type="image/webp" sizes={sizes} />
      <img
        src={asset.fallback}
        width={asset.width}
        height={asset.height}
        alt={decorative ? '' : altOverride ?? asset.alt}
        aria-hidden={decorative || undefined}
        loading={eager ? 'eager' : 'lazy'}
        decoding="async"
        fetchPriority={eager ? 'high' : 'auto'}
        referrerPolicy="no-referrer"
        onError={() => setFailed(true)}
        className={`w-full h-full ${asset.focalClass || 'object-cover'} ${imgClassName}`}
      />
    </picture>
  );
};
