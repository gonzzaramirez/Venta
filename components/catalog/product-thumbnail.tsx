'use client';

import { useState } from 'react';
import { Package } from 'lucide-react';

const sizeClasses = {
  sm: 'size-9 rounded-[8px]',
  md: 'size-11 rounded-[10px]',
  lg: 'size-14 rounded-[10px]',
} as const;

export function ProductThumbnail({
  src,
  alt,
  size = 'sm',
  className = '',
}: {
  src?: string | null;
  alt: string;
  size?: keyof typeof sizeClasses;
  className?: string;
}) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const cleanSrc = src?.trim() || null;
  const showImage = Boolean(cleanSrc) && failedSrc !== cleanSrc;

  return (
    <div
      className={`relative flex shrink-0 items-center justify-center overflow-hidden border border-border bg-paper ${sizeClasses[size]} ${className}`}
    >
      {showImage && cleanSrc ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          alt={alt}
          className="size-full object-contain p-0.5"
          decoding="async"
          loading="lazy"
          onError={() => setFailedSrc(cleanSrc)}
          referrerPolicy="no-referrer"
          src={cleanSrc}
        />
      ) : (
        <Package className="size-4 text-muted-foreground/70" />
      )}
    </div>
  );
}
