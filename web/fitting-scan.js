// Look for short callouts inside a matched front, away from cabinet edges,
// dividers and dimension arrows. Include wider crops for off-center writing.
const fittingRegions = {
  basket: [
    { x: .24, y: .015, w: .50, h: .24 },
    { x: .10, y: .01, w: .80, h: .30 },
    { x: .12, y: .24, w: .76, h: .61 },
  ],
  pullout: [
    { x: .30, y: .13, w: .55, h: .39 },
    { x: .15, y: .13, w: .55, h: .39 },
    { x: .12, y: .11, w: .76, h: .60 },
  ],
};

const calloutPattern = {
  basket: /^3\s*[-.]?\s*D(?:\s+baskets?)?\.?$/i,
  pullout: /^B\.?\s*T\.?(?:\s*[-:=]\s*1)?$/i,
};

export function fittingCallout(lines, fitting) {
  const match = lines.find(line => line.confidence >= 32 && calloutPattern[fitting].test(line.text.trim()));
  return match?.text.trim() || '';
}

function removeSpeckles(pixels, width, height) {
  const clean = new Uint8Array(pixels.length);
  const neighbours = new Uint8Array(9);
  for (let row = 0; row < height; row++) {
    const above = Math.max(0, row - 1) * width;
    const middle = row * width;
    const below = Math.min(height - 1, row + 1) * width;
    for (let col = 0; col < width; col++) {
      const left = Math.max(0, col - 1);
      const right = Math.min(width - 1, col + 1);
      neighbours[0] = pixels[above + left];
      neighbours[1] = pixels[above + col];
      neighbours[2] = pixels[above + right];
      neighbours[3] = pixels[middle + left];
      neighbours[4] = pixels[middle + col];
      neighbours[5] = pixels[middle + right];
      neighbours[6] = pixels[below + left];
      neighbours[7] = pixels[below + col];
      neighbours[8] = pixels[below + right];
      neighbours.sort();
      clean[middle + col] = neighbours[4];
    }
  }
  return clean;
}

function labelCanvas(photo, cabinet, crop) {
  const x = Math.round((cabinet.x + crop.x * cabinet.w) * photo.naturalWidth);
  const y = Math.round((cabinet.y + crop.y * cabinet.h) * photo.naturalHeight);
  const right = Math.round((cabinet.x + (crop.x + crop.w) * cabinet.w) * photo.naturalWidth);
  const bottom = Math.round((cabinet.y + (crop.y + crop.h) * cabinet.h) * photo.naturalHeight);
  const width = Math.max(1, right - x);
  const height = Math.max(1, bottom - y);
  const sample = document.createElement('canvas');
  sample.width = width;
  sample.height = height;
  const ctx = sample.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(photo, x, y, width, height, 0, 0, width, height);
  const image = ctx.getImageData(0, 0, width, height);
  const grayscale = Uint8Array.from({ length: width * height }, (_, pixel) => {
    const offset = 4 * pixel;
    return Math.round(.299 * image.data[offset] + .587 * image.data[offset + 1] + .114 * image.data[offset + 2]);
  });
  const ink = removeSpeckles(grayscale, width, height);

  // Compare the handwriting with the nearby paper tone, which can vary
  // substantially across a photographed sketch.
  const stride = width + 1;
  const sums = new Uint32Array(stride * (height + 1));
  for (let row = 0; row < height; row++) {
    let sum = 0;
    for (let col = 0; col < width; col++) {
      sum += ink[row * width + col];
      sums[(row + 1) * stride + col + 1] = sum + sums[row * stride + col + 1];
    }
  }
  for (let row = 0; row < height; row++) {
    const top = Math.max(0, row - 8);
    const bottom = Math.min(height, row + 9);
    for (let col = 0; col < width; col++) {
      const left = Math.max(0, col - 8);
      const right = Math.min(width, col + 9);
      const mean = (sums[bottom * stride + right] - sums[top * stride + right] -
        sums[bottom * stride + left] + sums[top * stride + left]) / ((right - left) * (bottom - top));
      const pixel = row * width + col;
      const offset = 4 * pixel;
      const value = 239 + 7 * (ink[pixel] - mean);
      image.data[offset] = image.data[offset + 1] = image.data[offset + 2] = value;
    }
  }
  ctx.putImageData(image, 0, 0);

  const enlarged = document.createElement('canvas');
  const scale = Math.min(4, 640 / Math.max(width, height));
  enlarged.width = Math.ceil(width * scale) + 40;
  enlarged.height = Math.ceil(height * scale) + 40;
  const destination = enlarged.getContext('2d');
  destination.fillStyle = '#f3f3f3';
  destination.fillRect(0, 0, enlarged.width, enlarged.height);
  destination.imageSmoothingQuality = 'high';
  destination.drawImage(sample, 20, 20, width * scale, height * scale);
  return enlarged;
}

export async function readFittingCallout(read, photo, area, fitting) {
  for (const region of fittingRegions[fitting]) {
    const callout = fittingCallout(await read(labelCanvas(photo, area, region)), fitting);
    if (callout) return callout;
  }
  return '';
}

export function applyFittingCallout(cabinet, fitting, callout) {
  const pullout = fitting === 'pullout';
  const name = pullout ? 'Bottle pullout' : '3D basket cabinet';
  const note = pullout ? 'The single narrow cut-list front is the pullout fascia.' :
    'The three cut-list fronts are basket fascias.';
  const evidence = cabinet.ocr?.evidence ?? [];
  return {
    ...cabinet, [fitting]: true, name: cabinet.name || name,
    ...(pullout ? { doors: 0, drawers: 0 } : {}),
    ocr: {
      evidence: callout ? [...new Set([callout, ...evidence])] : evidence,
      readings: [note, ...(cabinet.ocr?.readings ?? [])],
      warnings: cabinet.ocr?.warnings ?? [],
    },
  };
}
