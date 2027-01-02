/**
 * The page as a reader sees it, for placing things on it.
 *
 * pdf-lib draws in the page's own coordinates, which ignore two things every
 * viewer applies: the page's /Rotate (scanned documents are often stored
 * sideways and turned for display) and a crop box that does not start at 0,0.
 * Placing by `page.getSize()` puts a signature, field or page number in the
 * wrong spot, lying on its side, on those pages.
 *
 * `width` and `height` are the displayed size. `toPage(left, bottom)` takes a
 * point measured from the displayed page's lower-left corner and returns the
 * point pdf-lib needs. Draw with `rotate: degrees(rotation)` so the result
 * stands upright.
 */
export function pageView(page) {
  const media = page.getMediaBox();
  const crop = page.getCropBox();
  // A crop box only counts where it overlaps the page (ISO 32000, 14.11.2).
  const x = Math.max(media.x, crop.x);
  const y = Math.max(media.y, crop.y);
  const right = Math.min(media.x + media.width, crop.x + crop.width);
  const top = Math.min(media.y + media.height, crop.y + crop.height);
  const box = right > x && top > y ? { x, y, width: right - x, height: top - y } : media;

  const rotation = ((Math.round(page.getRotation().angle / 90) * 90) % 360 + 360) % 360;
  const sideways = rotation === 90 || rotation === 270;

  const toPage = (left, bottom) => {
    switch (rotation) {
      case 90: return { x: box.x + box.width - bottom, y: box.y + left };
      case 180: return { x: box.x + box.width - left, y: box.y + box.height - bottom };
      case 270: return { x: box.x + bottom, y: box.y + box.height - left };
      default: return { x: box.x + left, y: box.y + bottom };
    }
  };

  return {
    width: sideways ? box.height : box.width,
    height: sideways ? box.width : box.height,
    rotation,
    toPage,
  };
}

/**
 * Where to start drawing a `width` × `height` item so that its middle lands on
 * the middle of the page when it is turned by `angle` degrees. pdf-lib turns
 * things around their lower-left corner, not their centre.
 */
export function centredStart(view, width, height, angle) {
  const rad = (angle * Math.PI) / 180;
  return {
    left: view.width / 2 - (width / 2) * Math.cos(rad) + (height / 2) * Math.sin(rad),
    bottom: view.height / 2 - (width / 2) * Math.sin(rad) - (height / 2) * Math.cos(rad),
  };
}
