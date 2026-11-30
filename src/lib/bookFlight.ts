// A book that keeps moving after the page has changed underneath it.
//
// Clicking a book on the shelf starts two things at once: the book comes off
// the shelf, and the browser goes and fetches its page. The book cannot be
// the one on the shelf, because that element is inside the library page and
// React throws it away the moment the route changes — which is exactly when
// the animation is halfway through.
//
// So the book that flies is a copy, built in plain DOM and parked on
// document.body, where nothing React does can touch it. The shelf hides its
// own book, the copy carries on through the route change, and the new page
// says where to put it down: on the cover in its hero, which it keeps hidden
// until the copy has arrived and can be swapped for it.
//
// Two movements, on two elements, for one reason. The lift is three
// dimensional — up, forward, and turning to show the cover that was folded
// into the screen all along — and it happens inside a perspective. The flight
// across to the next page is a flat translate and scale of the whole stage,
// which is a thing you can only do reliably from outside that perspective.
// Hence the plate (2D, viewport sized) holding the camera holding the book.

// Long enough to read as a hand closing on a book. The route it fires
// alongside takes about the same time to answer, so the two usually finish
// together and the flight never visibly pauses.
const LIFT_MS = 340;
const LAND_MS = 440;
// If the page never calls back — a failed route, a user who went elsewhere —
// the copy puts itself away rather than hanging over the site forever.
const ABANDON_MS = 3000;
// How long the landing will wait for the full size cover to arrive before
// going anyway. The hero asks for a bigger file than the shelf did, so it is
// usually still in flight when the lift ends.
const IMAGE_WAIT_MS = 300;

// Off the shelf, out into the room, and round to face the viewer. The
// rotation stops half a degree short of square on: at exactly 90 the face is
// edge on to the projection, which is a licence for the compositor to drop it
// altogether.
const LIFT_TRANSFORM = 'translateY(-26px) translateZ(88px) rotateY(-89.5deg)';

// And then, for as long as it is kept waiting, it keeps coming. The page it
// is going to usually answers before the lift has even finished, so this is
// rarely seen — but when the network is slow it is the difference between a
// book being held and a book that has stopped dead in mid air. Slow enough
// that you would not catch it moving, far enough that it is never still.
const DRIFT_TRANSFORM = 'translateY(-36px) translateZ(108px) rotateY(-89.5deg)';
const DRIFT_MS = 5000;

interface Flight {
  bookId: string;
  // Viewport sized, fixed, holds everything else. The landing transform goes
  // here.
  plate: HTMLElement;
  // The book's own box. The lift transform goes here.
  stage: HTMLElement;
  // The cover itself: the thing being carried, and the thing whose position
  // the landing is worked out from.
  art: HTMLElement;
  // The faked page block at the fore edge. The real cover on the next page
  // has no such thing, so it is faded out on the way over.
  edge: HTMLElement | null;
  liftAt: number;
  drift: ReturnType<typeof setTimeout>;
  abandon: ReturnType<typeof setTimeout>;
  onPop: () => void;
  undo: () => void;
  landing: boolean;
}

let current: Flight | null = null;

function clear(flight: Flight) {
  clearTimeout(flight.abandon);
  clearTimeout(flight.drift);
  window.removeEventListener('popstate', flight.onPop);
  flight.plate.remove();
  if (current === flight) current = null;
}

// Asked by a book's page, during its first render, whether it is the
// destination of a book that is currently in the air. If it is, it keeps its
// own cover hidden and waits to be handed one.
export function flightPendingFor(id: string): boolean {
  return current != null && current.bookId === id && !current.landing;
}

export function launchFlight(
  bookEl: HTMLElement,
  slotEl: HTMLElement,
  bookId: string
): boolean {
  if (current || typeof document === 'undefined') return false;

  // Measured with the hover lift taken off, so the book leaves from where it
  // stands on the shelf rather than from wherever the pointer had nudged it.
  const priorTransform = bookEl.style.transform;
  const priorTransition = bookEl.style.transition;
  bookEl.style.transition = 'none';
  bookEl.style.transform = 'none';
  const bookRect = bookEl.getBoundingClientRect();
  const slotRect = slotEl.getBoundingClientRect();

  const restore = () => {
    bookEl.style.transform = priorTransform;
    bookEl.style.transition = priorTransition;
  };

  const clone = bookEl.cloneNode(true) as HTMLElement;
  const art = clone.querySelector<HTMLElement>('[data-flight="art"]');
  if (!art) {
    restore();
    return false;
  }

  // A copy of a button, with everything that made it a button taken off it.
  clone.setAttribute('aria-hidden', 'true');
  clone.removeAttribute('aria-label');
  clone.removeAttribute('data-tip');
  clone.tabIndex = -1;
  clone.style.transform = 'none';
  clone.style.transition = 'none';
  clone.style.pointerEvents = 'none';

  // The slot's inline style is where the book's measurements live, so the
  // copy is dressed from it: spine width, height, binding colours.
  const stage = document.createElement('div');
  stage.setAttribute('style', slotEl.getAttribute('style') ?? '');
  stage.style.position = 'absolute';
  stage.style.left = `${bookRect.left - slotRect.left}px`;
  stage.style.top = `${bookRect.top - slotRect.top}px`;
  stage.style.width = `${bookRect.width}px`;
  stage.style.height = `${bookRect.height}px`;
  stage.style.transformStyle = 'preserve-3d';
  stage.appendChild(clone);

  // The camera, laid over the slot the book came out of so that it looks
  // through the same point the shelf's own perspective looks through.
  const camera = document.createElement('div');
  camera.style.position = 'absolute';
  camera.style.left = `${slotRect.left}px`;
  camera.style.top = `${slotRect.top}px`;
  camera.style.width = `${slotRect.width}px`;
  camera.style.height = `${slotRect.height}px`;
  camera.style.perspective = window.getComputedStyle(slotEl).perspective;
  camera.appendChild(stage);

  const plate = document.createElement('div');
  plate.setAttribute('aria-hidden', 'true');
  plate.style.position = 'fixed';
  plate.style.left = '0';
  plate.style.top = '0';
  plate.style.width = '100%';
  plate.style.height = '100%';
  plate.style.zIndex = '150';
  plate.style.pointerEvents = 'none';
  plate.appendChild(camera);
  document.body.appendChild(plate);

  // The copy has to be given a resting style of its own before it is told to
  // move, or the browser has nothing to transition from and the book simply
  // appears in the air.
  void stage.offsetWidth;
  stage.style.transition = `transform ${LIFT_MS}ms cubic-bezier(0.34, 0.1, 0.22, 1)`;
  stage.style.transform = LIFT_TRANSFORM;

  bookEl.style.visibility = 'hidden';

  const flight: Flight = {
    bookId,
    plate,
    stage,
    art,
    edge: clone.querySelector<HTMLElement>('[data-flight="edge"]'),
    liftAt: performance.now() + LIFT_MS,
    drift: setTimeout(() => {
      stage.style.transition = `transform ${DRIFT_MS}ms linear`;
      stage.style.transform = DRIFT_TRANSFORM;
    }, LIFT_MS),
    landing: false,
    undo: () => {
      bookEl.style.visibility = '';
      restore();
    },
    // Going back before the book has landed means it is no longer going
    // anywhere. Next's own pushes do not fire this; only the back and
    // forward buttons do, which is exactly the case being caught.
    onPop: () => {
      if (current !== flight) return;
      flight.undo();
      clear(flight);
    },
    abandon: setTimeout(() => {
      if (!current) return;
      current.undo();
      clear(current);
    }, ABANDON_MS),
  };

  window.addEventListener('popstate', flight.onPop);
  current = flight;
  return true;
}

// Called by every book page as it mounts, whether or not a book is on its way
// to it. `reveal` shows that page's own cover, and is called at the moment the
// copy is sitting exactly on top of it so the swap cannot be seen.
//
// A page that is not the destination still has to say so: the book in the air
// is going somewhere that will now never ask for it, and it should be put
// away rather than left hanging over the site until the timeout notices.
// `slot` is asked for the destination element rather than given it, because
// the page can swap that element out while the book is still in the air: a
// book with no cover of its own renders an empty box, and then the record
// comes back from Open Library with one and the box becomes an image. Holding
// the first element would mean measuring a node that is no longer in the
// document, which has no size, and the book would vanish instead of landing.
export function arriveFlight(
  bookId: string,
  slot: () => HTMLElement | null,
  reveal: () => void
): void {
  const flight = current;
  if (!flight) {
    reveal();
    return;
  }
  if (flight.landing) return;

  if (flight.bookId !== bookId || !slot()) {
    flight.landing = true;
    reveal();
    clear(flight);
    return;
  }

  flight.landing = true;
  clearTimeout(flight.abandon);

  let started = false;
  const start = () => {
    if (started) return;
    started = true;

    // Wherever the book has got to — the end of the lift, or some way into
    // the drift that follows it — is where the flight starts from. Pinning
    // the transform to its current value first means reading the cover's
    // position and then moving it cannot disagree.
    clearTimeout(flight.drift);
    const held = window.getComputedStyle(flight.stage).transform;
    flight.stage.style.transition = 'none';
    flight.stage.style.transform = held;

    const landingOn = slot();
    const to = landingOn ? landingOn.getBoundingClientRect() : null;
    const from = flight.art.getBoundingClientRect();
    if (!to || to.width < 1 || from.width < 1) {
      reveal();
      clear(flight);
      return;
    }

    // One scale for both axes, which holds because the hero sizes its cover
    // to the same shape as the book's face. A cover cropped one way on the
    // shelf and another on the page would jump at the swap however well the
    // boxes lined up.
    const scale = to.width / from.width;
    flight.plate.style.transformOrigin = `${from.left}px ${from.top}px`;
    flight.plate.style.transition = `transform ${LAND_MS}ms cubic-bezier(0.22, 0.68, 0.14, 1)`;
    flight.plate.style.transform = `translate(${to.left - from.left}px, ${
      to.top - from.top
    }px) scale(${scale})`;

    if (flight.edge) {
      flight.edge.style.transition = `opacity ${Math.round(LAND_MS * 0.7)}ms linear`;
      flight.edge.style.opacity = '0';
    }

    window.setTimeout(() => {
      reveal();
      // A frame later, so the real cover is painted before the copy over it
      // goes away.
      requestAnimationFrame(() => clear(flight));
    }, LAND_MS);
  };

  const wait = Math.max(0, flight.liftAt - performance.now());
  window.setTimeout(() => {
    const landingOn = slot();
    const img = landingOn instanceof HTMLImageElement ? landingOn : null;
    if (!img || img.complete) {
      start();
      return;
    }
    const cap = window.setTimeout(start, IMAGE_WAIT_MS);
    const ready = () => {
      clearTimeout(cap);
      start();
    };
    img.addEventListener('load', ready, { once: true });
    img.addEventListener('error', ready, { once: true });
  }, wait);
}
