import assert from 'node:assert/strict';
import test from 'node:test';
import { findCabinetAreas } from '../web/cabinet-scan.js';

test('slanted outlines produce drafts alongside a readable cabinet ID', t => {
  const width = 640;
  const height = 400;
  const data = new Uint8ClampedArray(width * height * 4).fill(189);
  const outlines = [
    [[70, 110], [275, 124], [253, 300], [52, 285]],
    [[350, 135], [582, 148], [540, 319], [315, 305]],
  ];
  for (const corners of outlines) {
    for (const [index, [x, y]] of corners.entries()) {
      const [endX, endY] = corners[(index + 1) % corners.length];
      const steps = Math.max(Math.abs(endX - x), Math.abs(endY - y));
      for (let step = 0; step <= steps; step++) {
        const px = Math.round(x + (endX - x) * step / steps);
        const py = Math.round(y + (endY - y) * step / steps);
        for (let row = py - 1; row <= py + 1; row++) {
          for (let col = px - 1; col <= px + 1; col++) data[4 * (row * width + col)] = 132;
        }
      }
    }
  }
  const savedDocument = globalThis.document;
  globalThis.document = {
    createElement: () => ({ getContext: () => ({ drawImage() {}, getImageData: () => ({ width, height, data }) }) }),
  };
  t.after(() => {
    if (savedDocument === undefined) delete globalThis.document;
    else globalThis.document = savedDocument;
  });
  const canvas = { width, height };
  const bounds = { x: 0, y: 0, w: 1, h: 1 };
  const withoutLabels = findCabinetAreas(canvas, [], bounds);
  assert.equal(withoutLabels.unlabelled.length, 2);

  const withLabel = findCabinetAreas(canvas, [{ id: 'C-1', x: .26, y: .50 }], bounds);
  assert.ok(withLabel.areas.has('C-1'));
  assert.equal(withLabel.unlabelled.length, 1);
  assert.ok(withLabel.unlabelled[0].x > .4);
});
