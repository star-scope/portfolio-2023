import { useEffect, useState } from 'react';
import { DEFAULT_COVER_RATIO } from '../../lib/bookTypes';

// Width over height of a cover, so it can be shown whole.
//
// Remembered between pages as well as on the book, because the shelf and the
// book's own page have to agree on the shape while one flies onto the other.
const known = new Map<string, number>();

// The same picture comes in several sizes.
const keyOf = (url: string) => url.replace(/(-[SML])?\.jpg$|&size=\w+$/, '');

export default function useCoverRatio(
  url: string | null,
  saved: number | null | undefined
): { ratio: number; measured: number | null } {
  const key = url ? keyOf(url) : null;
  const [found, setFound] = useState<{ key: string; ratio: number } | null>(null);

  useEffect(() => {
    if (!url || !key || saved) return;
    const remembered = known.get(key);
    if (remembered) {
      setFound({ key, ratio: remembered });
      return;
    }
    let cancelled = false;
    const image = new Image();
    image.onload = () => {
      if (!image.naturalWidth || !image.naturalHeight) return;
      const ratio = image.naturalWidth / image.naturalHeight;
      known.set(key, ratio);
      if (!cancelled) setFound({ key, ratio });
    };
    image.src = url;
    return () => {
      cancelled = true;
    };
  }, [url, key, saved]);

  const measured = found && found.key === key ? found.ratio : null;
  return {
    ratio: saved || measured || (key && known.get(key)) || DEFAULT_COVER_RATIO,
    measured,
  };
}
