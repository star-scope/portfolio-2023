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
// Going back runs the same thing in reverse. The book page has no shelf to
// copy a book from, so it renders one offscreen purely as a stencil, and the
// copy made from that is laid exactly over the hero cover before being
// carried back to the slot it came out of.
//
// Two movements, on two elements, for one reason. The turn is three
// dimensional — the cover folded into the screen coming round to face you —
// and it happens inside a perspective. The journey across the page is a flat
// translate and scale of that whole camera, which is a thing you can only do
// reliably from outside the perspective. Hence the plate (2D, viewport
// sized) holding the camera holding the book.

// Long enough to read as a hand closing on a book. The route it fires
// alongside takes about the same time to answer, so the two usually finish
// together and the flight never visibly pauses.
const LIFT_MS = 340;
const LAND_MS = 440;
// The least time a book coming back off a page is allowed to hang in the
// hand before it starts for the shelf. Unlike the outward trip there is
// nothing to wait for here — the book is already facing you — so without a
// floor the lift off the page would not be seen at all.
const HOLD_MS = 160;
// If the page never calls back — a failed route, a shelf filtered down to
// nothing, a user who went elsewhere — the copy puts itself away rather than
// hanging over the site forever.
const ABANDON_MS = 3000;
const FADE_MS = 220;
// How long the landing will wait for the full size cover to arrive before
// going anyway. The hero asks for a bigger file than the shelf did, so it is
// usually still in flight when the lift ends.
const IMAGE_WAIT_MS = 300;
// And how long a book coming home will wait for the shelf to stop moving.
// The library restores its scroll position a few frames after it mounts, and
// a book put back before that lands where the shelf used to be.
const SETTLE_MS = 900;

const LIFT_EASE = 'cubic-bezier(0.34, 0.1, 0.22, 1)';
const LAND_EASE = 'cubic-bezier(0.22, 0.68, 0.14, 1)';
// Going home takes a little longer than coming out, because there are two
// things to do rather than one: cross the page and turn back spine out.
const RETURN_MS = 540;
const PICKUP_EASE = 'cubic-bezier(0.2, 0.74, 0.22, 1)';
// The turn is held back against the travel on purpose. A book that spins as
// it leaves reads as a card flipping; one that stays face on most of the way
// and turns as it reaches the shelf reads as being put away.
const TURN_EASE = 'cubic-bezier(0.62, 0.02, 0.3, 1)';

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

// Coming back the other way, that same move is the lift itself, so it goes
// further and at a pace you can see: up off the page and towards you, which
// with the perspective means a little larger than the cover it was lying on.
const PICKUP_TRANSFORM = 'translateY(-38px) translateZ(172px) rotateY(-89.5deg)';
const PICKUP_MS = 700;

// Because the turn stops short of square, the spine never quite goes: it ends
// as a sliver under a pixel wide, on the very line where it is decided whether
// it is facing you, and shimmers there for as long as the book is moving. So it
// is faded away while it still has some width, and back in on the way home once
// it has some again. Fractions of the turn each belongs to.
const SPINE_OUT = { delay: 0.5, length: 0.28 };
const SPINE_IN = { delay: 0.14, length: 0.16 };

interface Box {
  left: number;
  top: number;
  width: number;
  height: number;
}

type Direction = 'out' | 'back';

interface Flight {
  bookId: string;
  // 'out' is shelf to page, 'back' is page to shelf.
  direction: Direction;
  // Viewport sized, fixed, holds everything else. The journey across the page
  // is a transform on this.
  plate: HTMLElement;
  // Where the perspective lives, laid over the shelf slot so that the copy is
  // seen through the same point the real shelf is.
  camera: HTMLElement;
  // The book's own box. The turn is a transform on this.
  stage: HTMLElement;
  // The cover itself: the thing being carried, and the thing whose position
  // every mapping is worked out from.
  art: HTMLElement;
  // Only seen while the book is turned towards the shelf.
  spine: HTMLElement | null;
  // Not before this: the book has to have finished being picked up.
  readyAt: number;
  // Only the outward trip has one: the book it is waiting for is the page.
  drift?: ReturnType<typeof setTimeout>;
  abandon: ReturnType<typeof setTimeout>;
  onPop: () => void;
  undo: () => void;
  landing: boolean;
}

let current: Flight | null = null;

function clear(flight: Flight) {
  clearTimeout(flight.abandon);
  if (flight.drift) clearTimeout(flight.drift);
  window.removeEventListener('popstate', flight.onPop);
  flight.plate.remove();
  if (current === flight) current = null;
}

// Used when a book has nowhere to land: better than leaving it hanging, and
// better than having it blink out.
function giveUp(flight: Flight) {
  if (flight.landing) return;
  flight.landing = true;
  flight.undo();
  flight.plate.style.transition = `opacity ${FADE_MS}ms linear`;
  flight.plate.style.opacity = '0';
  setTimeout(() => clear(flight), FADE_MS);
}

function boxOf(el: Element): Box {
  const r = el.getBoundingClientRect();
  return { left: r.left, top: r.top, width: r.width, height: r.height };
}

function shift(box: Box, dx: number, dy: number): Box {
  return { ...box, left: box.left + dx, top: box.top + dy };
}

// Puts the camera over the slot and the book where it stands inside it, in
// viewport coordinates. Called again mid-flight when a book coming home finds
// out where its slot actually is.
function placeRig(camera: HTMLElement, stage: HTMLElement, book: Box, slot: Box) {
  camera.style.left = `${slot.left}px`;
  camera.style.top = `${slot.top}px`;
  camera.style.width = `${slot.width}px`;
  camera.style.height = `${slot.height}px`;
  stage.style.left = `${book.left - slot.left}px`;
  stage.style.top = `${book.top - slot.top}px`;
  stage.style.width = `${book.width}px`;
  stage.style.height = `${book.height}px`;
}

interface Copy {
  plate: HTMLElement;
  camera: HTMLElement;
  stage: HTMLElement;
  clone: HTMLElement;
  art: HTMLElement;
  spine: HTMLElement | null;
}

// The picture as it is right now, painted rather than loaded. A new image
// element can spend its first frames blank even when the file is already in the
// cache, and those are the frames being watched. Null if there is no picture to
// take yet.
function paint(from: Element | null, like: HTMLElement): HTMLCanvasElement | null {
  if (!(from instanceof HTMLImageElement) || !from.complete || !from.naturalWidth) return null;
  // Some covers are scans thousands of pixels wide.
  const width = Math.min(from.naturalWidth, 800);
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = Math.round((width * from.naturalHeight) / from.naturalWidth);
  const context = canvas.getContext('2d');
  if (!context) return null;
  context.imageSmoothingQuality = 'high';
  context.drawImage(from, 0, 0, canvas.width, canvas.height);
  canvas.className = like.className;
  canvas.setAttribute('data-flight', 'art');
  return canvas;
}

// Builds the stand-in and puts it on the page, unplaced and untransformed.
// `picture` is the element whose cover it should carry.
function buildCopy(
  bookEl: HTMLElement,
  slotEl: HTMLElement,
  picture: Element | null
): Copy | null {
  const clone = bookEl.cloneNode(true) as HTMLElement;
  let art = clone.querySelector<HTMLElement>('[data-flight="art"]');
  if (!art) return null;

  const painted = paint(picture, art);
  if (painted) {
    art.replaceWith(painted);
    art = painted;
  } else if (art instanceof HTMLImageElement) {
    art.loading = 'eager';
    art.decoding = 'sync';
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
  stage.style.transformStyle = 'preserve-3d';
  stage.appendChild(clone);

  const camera = document.createElement('div');
  camera.style.position = 'absolute';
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

  return {
    plate,
    camera,
    stage,
    clone,
    art,
    spine: clone.querySelector<HTMLElement>('[data-flight="spine"]'),
  };
}

function register(flight: Flight) {
  window.addEventListener('popstate', flight.onPop);
  current = flight;
}

// Maps one rectangle onto another with a transform on the plate. Uniform
// scale, which holds because a book's face and the cover on its page are cut
// to the same shape — one cropped differently from the other would jump at
// the swap however exactly the boxes lined up.
function mapPlate(plate: HTMLElement, from: Box, to: Box) {
  plate.style.transformOrigin = `${from.left}px ${from.top}px`;
  plate.style.transform = `translate(${to.left - from.left}px, ${to.top - from.top}px) scale(${
    to.width / from.width
  })`;
}

export function flightPendingFor(id: string): boolean {
  return current != null && current.direction === 'out' && current.bookId === id && !current.landing;
}

export function returnPendingFor(id: string): boolean {
  return (
    current != null && current.direction === 'back' && current.bookId === id && !current.landing
  );
}

// --- Shelf to page ---------------------------------------------------------

export function launchFlight(
  bookEl: HTMLElement,
  slotEl: HTMLElement,
  bookId: string
): boolean {
  if (current || typeof document === 'undefined') return false;

  // Measured with the hover lift taken off, since that is where the rig has to
  // stand. The lift itself is given back to the copy below, or the book would
  // drop onto the shelf for a frame before rising off it.
  const nudge = new DOMMatrixReadOnly(window.getComputedStyle(bookEl).transform).m42;
  const priorTransform = bookEl.style.transform;
  const priorTransition = bookEl.style.transition;
  bookEl.style.transition = 'none';
  bookEl.style.transform = 'none';
  const bookBox = boxOf(bookEl);
  const slotBox = boxOf(slotEl);

  const restore = () => {
    bookEl.style.transform = priorTransform;
    bookEl.style.transition = priorTransition;
  };

  const copy = buildCopy(bookEl, slotEl, bookEl.querySelector('[data-flight="art"]'));
  if (!copy) {
    restore();
    return false;
  }

  const { plate, camera, stage, art, spine } = copy;
  placeRig(camera, stage, bookBox, slotBox);
  stage.style.transform = `translateY(${nudge}px) translateZ(0px) rotateY(0deg)`;

  // The copy has to be given a resting style of its own before it is told to
  // move, or the browser has nothing to transition from and the book simply
  // appears in the air.
  void stage.offsetWidth;
  stage.style.transition = `transform ${LIFT_MS}ms ${LIFT_EASE}`;
  stage.style.transform = LIFT_TRANSFORM;
  fadeSpine(spine, 0, LIFT_MS, SPINE_OUT);

  bookEl.style.visibility = 'hidden';

  const flight: Flight = {
    bookId,
    direction: 'out',
    plate,
    camera,
    stage,
    art,
    spine,
    readyAt: performance.now() + LIFT_MS,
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
      giveUp(flight);
    },
    abandon: setTimeout(() => {
      if (current) giveUp(current);
    }, ABANDON_MS),
  };

  register(flight);
  return true;
}

// Called by every book page as it mounts, whether or not a book is on its way
// to it. `reveal` shows that page's own cover, and is called at the moment the
// copy is sitting exactly on top of it so the swap cannot be seen.
//
// A page that is not the destination still has to say so: the book in the air
// is going somewhere that will now never ask for it, and it should be put
// away rather than left hanging over the site until the timeout notices.
//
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
  if (!flight || flight.direction !== 'out') {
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

    const from = freeze(flight);
    const landingOn = slot();
    const to = landingOn ? boxOf(landingOn) : null;
    if (!to || to.width < 1 || from.width < 1) {
      reveal();
      clear(flight);
      return;
    }

    flight.plate.style.transition = `transform ${LAND_MS}ms ${LAND_EASE}`;
    mapPlate(flight.plate, from, to);
    finish(flight, reveal);
  };

  const wait = Math.max(0, flight.readyAt - performance.now());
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

// --- Page to shelf ---------------------------------------------------------

// `bookEl` and `slotEl` are the offscreen stencil the book's page keeps for
// this purpose; `heroEl` is the cover on that page, which the copy is laid
// over before either of them moves.
export function launchReturn(
  bookEl: HTMLElement,
  slotEl: HTMLElement,
  heroEl: HTMLElement,
  bookId: string
): boolean {
  if (current || typeof document === 'undefined') return false;

  const heroBox = boxOf(heroEl);
  if (heroBox.width < 1) return false;

  // The page's cover is already loaded and at a better size than the shelf's
  // would be, so the copy carries that picture.
  const copy = buildCopy(bookEl, slotEl, heroEl);
  if (!copy) return false;

  const { plate, camera, stage, art, spine } = copy;

  // The stencil is parked far off the page, so the rig is placed by the shape
  // of it rather than the position: the book's own box put where the cover on
  // this page is.
  const stencilBook = boxOf(bookEl);
  const dx = heroBox.left - stencilBook.left;
  const dy = heroBox.top - stencilBook.top;
  placeRig(camera, stage, shift(stencilBook, dx, dy), shift(boxOf(slotEl), dx, dy));

  // Turned to face the viewer and laid exactly over the cover it is standing
  // in for, before anything is allowed to move.
  stage.style.transition = 'none';
  stage.style.transform = LIFT_TRANSFORM;
  if (spine) spine.style.opacity = '0';
  mapPlate(plate, boxOf(art), heroBox);

  const priorVisibility = heroEl.style.visibility;
  heroEl.style.visibility = 'hidden';

  // And then picked up off the page: the same move the outward trip makes
  // while it waits, taken at a pace you can see.
  void stage.offsetWidth;
  stage.style.transition = `transform ${PICKUP_MS}ms ${PICKUP_EASE}`;
  stage.style.transform = PICKUP_TRANSFORM;

  const flight: Flight = {
    bookId,
    direction: 'back',
    plate,
    camera,
    stage,
    art,
    spine,
    readyAt: performance.now() + HOLD_MS,
    landing: false,
    undo: () => {
      heroEl.style.visibility = priorVisibility;
    },
    onPop: () => {
      if (current !== flight) return;
      giveUp(flight);
    },
    abandon: setTimeout(() => {
      if (current) giveUp(current);
    }, ABANDON_MS),
  };

  register(flight);
  return true;
}

// Called by every book on the shelf as it mounts. The one that is being
// brought back hides itself until the copy is standing in its place.
export function arriveShelf(
  bookId: string,
  book: () => HTMLElement | null,
  slot: () => HTMLElement | null,
  reveal: () => void
): void {
  const flight = current;
  if (!flight || flight.direction !== 'back' || flight.bookId !== bookId) {
    reveal();
    return;
  }
  if (flight.landing) return;

  if (!book() || !slot()) {
    flight.landing = true;
    reveal();
    clear(flight);
    return;
  }

  flight.landing = true;
  clearTimeout(flight.abandon);

  const start = () => {
    const bookEl = book();
    const slotEl = slot();
    if (!bookEl || !slotEl) {
      reveal();
      clear(flight);
      return;
    }

    // Where the cover is now, before the rig is moved out from under it.
    const from = freeze(flight);

    // The rig goes to the shelf. Nothing has been told to animate yet, so the
    // copy jumps there with it — and is put straight back where it was by a
    // transform on the plate, which is then what gets animated away. The book
    // is in two places for no frames at all.
    //
    // The plate is cleared before the measurement, not after. It is still
    // carrying the transform that laid this copy over the hero, and a
    // position read through that is not the position the new transform will
    // replace it with: the book would be put back somewhere it never was.
    flight.plate.style.transition = 'none';
    flight.plate.style.transform = 'none';
    placeRig(flight.camera, flight.stage, boxOf(bookEl), boxOf(slotEl));
    const moved = boxOf(flight.art);
    if (moved.width < 1 || from.width < 1) {
      reveal();
      clear(flight);
      return;
    }
    mapPlate(flight.plate, moved, from);
    void flight.plate.offsetWidth;

    // Home is the rig's own geometry with nothing applied to it: the plate
    // back to no transform, the book back to standing straight. Both at once,
    // so it turns spine out as it goes.
    flight.plate.style.transition = `transform ${RETURN_MS}ms ${LAND_EASE}`;
    flight.plate.style.transform = 'none';
    flight.stage.style.transition = `transform ${RETURN_MS}ms ${TURN_EASE}`;
    flight.stage.style.transform = 'none';
    fadeSpine(flight.spine, 1, RETURN_MS, SPINE_IN);
    finish(flight, reveal, RETURN_MS);
  };

  // The library puts its scroll position back a few frames after it mounts,
  // so the shelf is still moving when the first book reports in. Waiting for
  // two frames that agree is what stops the book being filed where the slot
  // was rather than where it is.
  const deadline = performance.now() + SETTLE_MS;
  let previous: string | null = null;
  const settle = () => {
    const bookEl = book();
    if (!bookEl) {
      reveal();
      clear(flight);
      return;
    }
    const r = bookEl.getBoundingClientRect();
    const here = `${Math.round(r.left)}:${Math.round(r.top)}`;
    const still = here === previous || performance.now() > deadline;
    previous = here;
    if (!still || performance.now() < flight.readyAt) {
      requestAnimationFrame(settle);
      return;
    }
    start();
  };
  requestAnimationFrame(settle);
}

// --- Shared ----------------------------------------------------------------

// Pins the book to wherever it has got to — the end of a lift, some way into
// a drift — and reports where its cover is. Reading a position and then
// moving from it cannot disagree if the movement is stopped first.
function freeze(flight: Flight): Box {
  if (flight.drift) clearTimeout(flight.drift);
  const held = window.getComputedStyle(flight.stage).transform;
  flight.stage.style.transition = 'none';
  flight.stage.style.transform = held;
  return boxOf(flight.art);
}

function fadeSpine(
  spine: HTMLElement | null,
  to: number,
  turn: number,
  when: { delay: number; length: number }
) {
  if (!spine) return;
  spine.style.transition = `opacity ${Math.round(turn * when.length)}ms linear ${Math.round(
    turn * when.delay
  )}ms`;
  spine.style.opacity = String(to);
}

function finish(flight: Flight, reveal: () => void, after: number = LAND_MS) {
  window.setTimeout(() => {
    reveal();
    // A frame later, so the real thing is painted before the copy over it
    // goes away.
    requestAnimationFrame(() => clear(flight));
  }, after);
}
