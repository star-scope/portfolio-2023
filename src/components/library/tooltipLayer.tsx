import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';

// useLayoutEffect has no meaning on the server and React says so loudly. This
// component renders nothing until a pointer has moved, so the server pass is
// always null and the warning is pure noise -- but silencing it by reaching
// for useEffect on the client too would let the bubble paint once in the
// wrong place before being measured.
const useIsomorphicLayoutEffect = typeof window !== 'undefined' ? useLayoutEffect : useEffect;
import { createPortal } from 'react-dom';
import styles from './library.module.css';

// One tooltip for the whole page, drawn at the end of the document.
//
// The obvious version is a ::after on the element itself, and that is what
// this replaces. It works until the trigger sits inside anything that scrolls:
// the modals here are overflow-y: auto, and overflow clips every edge, so a
// bubble drawn above a chip near the top of a dialog is simply cut in half.
// No amount of z-index helps, because clipping happens before stacking.
//
// Escaping that means not being a child of the thing that clips. So the bubble
// is portalled to the body and positioned against the trigger's rect, in fixed
// coordinates, outside every scroll container on the page.
//
// It listens on the document rather than being wired into each component, so
// anything carrying data-tip gets one, including markup that appears later.

interface Tip {
  text: string;
  // Fixed-position coordinates: the midpoint of the trigger, and its edges.
  centreX: number;
  top: number;
  bottom: number;
}

const GAP = 9;
const EDGE = 8;

const TooltipLayer: React.FC = () => {
  const [tip, setTip] = useState<Tip | null>(null);
  // Resolved after measuring, so the bubble can be kept on screen and flipped
  // under the trigger when there is no room above it.
  const [placed, setPlaced] = useState<{ left: number; top: number; below: boolean } | null>(null);
  const bubble = useRef<HTMLDivElement>(null);

  const show = useCallback((target: HTMLElement) => {
    const text = target.getAttribute('data-tip');
    if (!text) return;
    const r = target.getBoundingClientRect();
    setPlaced(null);
    setTip({ text, centreX: r.left + r.width / 2, top: r.top, bottom: r.bottom });
  }, []);

  const hide = useCallback(() => {
    setTip(null);
    setPlaced(null);
  }, []);

  useEffect(() => {
    const onOver = (e: Event) => {
      const el = (e.target as HTMLElement | null)?.closest?.('[data-tip]') as HTMLElement | null;
      if (el) show(el);
    };
    const onOut = (e: Event) => {
      const el = (e.target as HTMLElement | null)?.closest?.('[data-tip]');
      if (el) hide();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') hide();
    };

    document.addEventListener('mouseover', onOver);
    document.addEventListener('mouseout', onOut);
    // A hint about what a control does has done its job once the control has
    // been used, and the pointer is still sitting on it afterwards. It was
    // left hanging over a book on its way off the shelf.
    document.addEventListener('click', hide, true);
    document.addEventListener('focusin', onOver);
    document.addEventListener('focusout', onOut);
    document.addEventListener('keydown', onKey);
    // A tooltip measured against a rect that has since moved points at nothing,
    // and both the page and the modals scroll. Capture catches the modal's own
    // scrolling too, which does not reach the document otherwise.
    window.addEventListener('scroll', hide, true);
    window.addEventListener('resize', hide);

    return () => {
      document.removeEventListener('mouseover', onOver);
      document.removeEventListener('mouseout', onOut);
      document.removeEventListener('click', hide, true);
      document.removeEventListener('focusin', onOver);
      document.removeEventListener('focusout', onOut);
      document.removeEventListener('keydown', onKey);
      window.removeEventListener('scroll', hide, true);
      window.removeEventListener('resize', hide);
    };
  }, [show, hide]);

  // Measured once it is in the document but before the browser paints it, so
  // it never appears in the wrong place first.
  useIsomorphicLayoutEffect(() => {
    if (!tip || !bubble.current) return;
    const box = bubble.current.getBoundingClientRect();
    const below = tip.top - box.height - GAP < EDGE;
    const left = Math.min(
      Math.max(tip.centreX - box.width / 2, EDGE),
      window.innerWidth - box.width - EDGE
    );
    setPlaced({
      left,
      top: below ? tip.bottom + GAP : tip.top - box.height - GAP,
      below,
    });
  }, [tip]);

  if (!tip || typeof document === 'undefined') return null;

  return createPortal(
    <div
      ref={bubble}
      className={styles.tipBubble}
      role="tooltip"
      style={{
        left: placed ? placed.left : tip.centreX,
        top: placed ? placed.top : tip.top,
        // Hidden for the frame between mounting and measuring.
        opacity: placed ? 1 : 0,
      }}
    >
      {tip.text}
    </div>,
    document.body
  );
};

export default TooltipLayer;
