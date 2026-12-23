import React, { useRef, useState } from 'react';
import styles from './library.module.css';

// 2:3, matching the cards and Steam's own library capsules.
const ART_WIDTH = 600;
const ART_HEIGHT = 900;
const ACCEPT = 'image/jpeg,image/png,image/webp';

interface ArtUploadProps {
  gameId: string;
  // The art in use now, custom or otherwise, so there is something to compare
  // a replacement against.
  currentArt: string | null;
  hasCustomArt: boolean;
  // Books come in every shape, so theirs are scaled down but never cropped.
  keepShape?: boolean;
  onUploaded: (url: string) => void;
  onCleared: () => void;
}

// Drawn to a canvas at the target size before it is sent.
//
// Phone photographs and press shots run to several megabytes, which is slow to
// upload, slow to serve, and larger than the store will accept in one value.
// Resizing here means the thing that reaches the server is already the thing
// that will be displayed, and the server can reject anything that is not.
//
// Cropped rather than letterboxed: these are posters, and a poster with bars
// down the side is worse than one with its edges trimmed.
function resizeToCover(file: File, keepShape: boolean): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read that file'));
    reader.onload = () => {
      const image = new Image();
      image.onerror = () => reject(new Error('That file is not an image the browser can open'));
      image.onload = () => {
        const canvas = document.createElement('canvas');
        const fit = Math.min(1, ART_WIDTH / image.width, ART_HEIGHT / image.height);
        const width = keepShape ? Math.round(image.width * fit) : ART_WIDTH;
        const height = keepShape ? Math.round(image.height * fit) : ART_HEIGHT;
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Could not prepare the image'));
          return;
        }

        const scale = Math.max(width / image.width, height / image.height);
        const w = image.width * scale;
        const h = image.height * scale;
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(image, (width - w) / 2, (height - h) / 2, w, h);

        resolve(canvas.toDataURL('image/jpeg', 0.88));
      };
      image.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

const ArtUpload: React.FC<ArtUploadProps> = ({
  gameId,
  currentArt,
  hasCustomArt,
  keepShape = false,
  onUploaded,
  onCleared,
}) => {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handle = async (file: File | undefined) => {
    if (!file) return;
    setError(null);
    setBusy(true);
    try {
      const image = await resizeToCover(file, keepShape);
      const response = await fetch('/api/library/art', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: gameId, image }),
      });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(body?.error || 'Upload failed');
      onUploaded(body.url);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Upload failed');
    } finally {
      setBusy(false);
      if (input.current) input.current.value = '';
    }
  };

  const clear = async () => {
    setBusy(true);
    setError(null);
    try {
      await fetch(`/api/library/art?id=${encodeURIComponent(gameId)}`, { method: 'DELETE' });
      onCleared();
    } catch {
      setError('Could not remove that image');
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <span className={styles.fieldLabel}>COVER ART</span>

      <div className={styles.artRow}>
        {currentArt ? (
          <img
            className={`${styles.artPreview} ${keepShape ? styles.wholeCover : ''}`}
            src={currentArt} alt="Current cover art" />
        ) : (
          <span className={styles.artPreview} />
        )}

        <div className={styles.artSide}>
          {!keepShape && (
            <>
              <p className={styles.artSpec}>
                {ART_WIDTH} × {ART_HEIGHT}, 2:3 portrait
              </p>
              <p className={styles.artHint}>
                Anything else is scaled to fill and centre-cropped, so a wide image loses its
                sides. JPEG, PNG or WebP.
              </p>
            </>
          )}

          <div className={styles.artButtons}>
            <button
              type="button"
              className={styles.chip}
              disabled={busy}
              onClick={() => input.current?.click()}
            >
              {busy ? 'WORKING…' : hasCustomArt ? 'REPLACE' : 'UPLOAD'}
            </button>

            {hasCustomArt && (
              <button type="button" className={styles.chip} disabled={busy} onClick={clear}>
                USE ORIGINAL
              </button>
            )}
          </div>

          {error && <p className={styles.artError}>{error}</p>}
        </div>
      </div>

      <input
        ref={input}
        className={styles.visuallyHidden}
        type="file"
        accept={ACCEPT}
        onChange={(e) => handle(e.target.files?.[0])}
      />
    </>
  );
};

export default ArtUpload;
