import { useEffect, useState } from 'react';
import { coverAt } from '../../lib/bookTypes';

// The small cover straight away, since the shelf has usually loaded it
// already, and the full one in its place once that is ready to draw.
export default function useSharpCover(url: string | null): string | null {
  const small = coverAt(url, 'small');
  const full = coverAt(url, 'full');
  const [ready, setReady] = useState<string | null>(null);

  useEffect(() => {
    if (!full || full === small) return;
    let cancelled = false;
    const image = new Image();
    image.src = full;
    image
      .decode()
      .then(() => {
        if (!cancelled) setReady(full);
      })
      // The small one is already up, so there is nothing to put right.
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [full, small]);

  return ready && ready === full ? full : small;
}
