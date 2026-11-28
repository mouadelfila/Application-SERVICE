import { useEffect, useState } from 'react';
import { Package } from 'lucide-react';

interface ProductImageProps {
  src: string;
  alt: string;
  productId?: number;
  className?: string;
}

function isPlaceholderExampleUrl(url: string): boolean {
  if (!url) return true;
  try {
    const parsed = new URL(url);
    return (
      parsed.hostname === 'example.com' ||
      parsed.hostname.endsWith('.example.com') ||
      parsed.hostname === 'example.org' ||
      parsed.hostname.endsWith('.example.org') ||
      parsed.hostname === 'example.net' ||
      parsed.hostname.endsWith('.example.net')
    );
  } catch {
    return !url.startsWith('/');
  }
}

function buildSeed(productId: number | undefined, src: string, alt: string): string {
  if (typeof productId === 'number' && Number.isFinite(productId) && productId > 0) {
    return `service-${productId}`;
  }
  const input = `${src}|${alt}`;
  let h = 2166136261;
  for (let i = 0; i < input.length; i += 1) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return `service-${(h >>> 0).toString(36)}`;
}

export function ProductImage({ src, alt, productId, className = '' }: ProductImageProps) {
  const [hasError, setHasError] = useState(false);

  const resolvedSrc =
    src && !isPlaceholderExampleUrl(src)
      ? src
      : `https://picsum.photos/seed/${buildSeed(productId, src, alt)}/640/480`;

  useEffect(() => {
    setHasError(false);
  }, [resolvedSrc]);

  if (hasError) {
    const initials = alt
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((w) => w[0]?.toUpperCase() ?? '')
      .join('');

    return (
      <div
        className={`flex flex-col items-center justify-center gap-1.5 bg-gradient-to-br from-neutral-100 to-neutral-200/80 px-3 text-center text-neutral-500 ${className}`}
        role="img"
        aria-label={alt}
      >
        <div className="flex h-10 w-10 items-center justify-center rounded-full bg-white/80 text-xs font-bold tracking-wide text-neutral-700 shadow-xs">
          {initials || <Package className="h-5 w-5 stroke-[1.5]" />}
        </div>
        <span className="line-clamp-1 max-w-full text-[11px] font-medium text-neutral-500">
          {alt}
        </span>
      </div>
    );
  }

  return (
    <img
      src={resolvedSrc}
      alt={alt}
      loading="lazy"
      decoding="async"
      referrerPolicy="no-referrer"
      onError={() => setHasError(true)}
      className={className}
    />
  );
}
