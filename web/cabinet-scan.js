import { basketDimensions, basketKitPattern, bottlePulloutPattern, kinds, newModule } from './hardware.js';

const idPattern = /\bC\s*[-–.:]?\s*(\d{1,3})\b/gi;
const inch = '(?:["″”]|in(?:ches)?\\b)';
const dimension = '(\\d{1,2}(?:\\.\\d+)?\\s*[x×]\\s*\\d{1,2}(?:\\.\\d+)?)';
const propertyLabels = {
  kind: 'Cabinet type', width: 'Width', depth: 'Depth', height: 'Height', doors: 'Doors', drawers: 'Drawers',
  shelves: 'Shelves', handles: 'Handles', hinge: 'Hinge type', slide: 'Drawer hardware length',
  drawerSystem: 'Drawer hardware', basket: '3-basket kit', basketSize: 'Basket size',
  pullout: 'Bottle pullout', pulloutSize: 'Bottle pullout size',
  pulloutSlide: 'Pullout channel length', microwave: 'Microwave bracket',
};
const fittingNames = {
  standard: '0°', right: '90°', wide: '180°', offset: '8°',
  slides: 'Standard channels', tandem: 'Tandem', metabox: 'Metabox',
};

function boxForLabel(line, match) {
  let offset = 0;
  const words = [];
  for (const word of line.words ?? []) {
    const end = offset + word.text.length;
    if (end > match.index && offset < match.index + match[0].length) words.push(word.box);
    offset = end + 1;
  }
  if (!words.length) return line.box;
  return [
    Math.min(...words.map(box => box[0])), Math.min(...words.map(box => box[1])),
    Math.max(...words.map(box => box[2])), Math.max(...words.map(box => box[3])),
  ];
}

export function scanLabels(lines) {
  const labels = new Map();
  for (const line of lines) {
    if (line.confidence < 15) continue;
    for (const match of line.text.matchAll(idPattern)) {
      const id = 'C-' + Number(match[1]);
      if ((labels.get(id)?.line.confidence ?? -1) >= line.confidence) continue;
      labels.set(id, { id, box: boxForLabel(line, match), line });
    }
  }
  return [...labels.values()];
}

export function readCabinet(lines, expectedId) {
  const labels = scanLabels(lines);
  const text = lines.filter(line => line.confidence >= 25)
    .map(line => line.text.replace(idPattern, ' ')).join('\n');
  const details = {};
  const warnings = [];
  if (labels.length > 1) {
    warnings.push('This area contains several cabinet IDs. Select one cabinet to read its notes.');
  } else if (expectedId && labels[0] && labels[0].id !== expectedId) {
    warnings.push('Read ' + labels[0].id + ' in the area for ' + expectedId + '. Check the selected cabinet.');
  } else {
    extractDetails(text, details, warnings);
  }

  return {
    id: labels.length === 1 ? labels[0].id : null,
    details,
    warnings,
    evidence: lines.filter(line => line.text.trim()).slice(0, 20).map(line => line.text.slice(0, 200)),
  };
}

function extractDetails(text, details, warnings) {
  const set = (field, values) => {
    const different = [...new Set(values)];
    if (different.length === 1) details[field] = different[0];
    if (different.length > 1) warnings.push('Check conflicting values for ' + propertyLabels[field].toLowerCase() + '.');
  };
  const numbers = (pattern, max) => [...text.matchAll(pattern)]
    .map(match => Number(match[1])).filter(value => value <= max);
  for (const [field, word] of [
    ['doors', 'doors?'], ['drawers', 'drawers?|drws?'], ['shelves', 'shelves|shelf'], ['handles', 'handles?'],
  ]) {
    const before = new RegExp('(?<![\\d.])\\b(\\d+)\\s*(?:' + word + ')\\b(?!\\s*(?:bottle|bracket))', 'gi');
    const after = new RegExp('\\b(?:' + word + ')\\s*[:=]\\s*(\\d+)\\b', 'gi');
    const counts = [...numbers(before, 100), ...numbers(after, 100)];
    if (field === 'drawers' && !counts.length) {
      if (/\b3\s*D\b(?!\s*basket)/i.test(text)) counts.push(3);
      counts.push(...numbers(/\bT\.?\s*D\.?\s*[-:=]\s*(\d{1,2})\b/gi, 100));
    }
    set(field, counts);
  }

  const kindRules = [
    ['sink', /\bsink\b/i], ['wall-corner', /\b(?:upper|wall|overhead)\s+corner\b/i], ['corner', /\bcorner\b/i],
    ['wall', /\b(?:upper|wall|overhead)\s+(?:cabinet|unit)\b/i],
    ['drawer', /\b3\s*D\b(?!\s*basket)|\b(?:drawer\s+(?:stack|unit)|tandem)\b/i],
    ['base', /\bbase\s+(?:cabinet|unit)\b/i],
    ['appliance', /\b(?:appliance\s+space|open\s+microwave\s+shelf)\b/i],
  ];
  details.kind = kindRules.find(([, pattern]) => pattern.test(text))?.[0];
  if (!details.kind && details.drawers > 0 && !details.doors) details.kind = 'drawer';
  if (!details.kind) delete details.kind;

  for (const [field, names] of [['width', 'width|w'], ['depth', 'depth|dep|dip|d'], ['height', 'height|h']]) {
    const pattern = new RegExp('\\b(?:' + names + ')\\s*[-:=]?\\s*(\\d{2,5})\\s*(?:mm)?\\b', 'gi');
    set(field, numbers(pattern, 12000).filter(value => value >= 50));
  }

  const hingeTypes = { 0: 'standard', 90: 'right', 180: 'wide', 8: 'offset' };
  set('hinge', [...text.matchAll(/\b(180|90|0|8)\s*°?\s+(?:hinges?|kobja)\b/gi)]
    .map(match => hingeTypes[match[1]]));

  const drawerParts = [...text.matchAll(new RegExp(
    '\\b(\\d{1,2})\\s*' + inch + '\\s*(?:drawer\\s+)?(channels?|tandem|metabox)\\b', 'gi',
  ))].filter(match => !/\bpull[ -]?out\b/i.test(text.slice(text.lastIndexOf('\n', match.index) + 1, match.index)));
  set('slide', drawerParts.map(match => Number(match[1])).filter(value => value > 0 && value <= 60));
  const systems = drawerParts.map(match => {
    const type = match[2].toLowerCase();
    return type.startsWith('channel') ? 'slides' : type;
  });
  if (!systems.length) {
    if (/\btandem\b|\bT\.?\s*D\.?\s*[-:=]\s*\d{1,2}\b/i.test(text)) systems.push('tandem');
    if (/\bmetabox\b/i.test(text)) systems.push('metabox');
  }
  set('drawerSystem', systems);

  for (const [field, pattern] of [
    ['basketSize', '(?:3d\\s+basket|basket\\s+(?:kit|set))'],
    ['pulloutSize', '(?:3[- ]shelf\\s+)?bottle\\s+pull[ -]?out'],
  ]) {
    const before = [...text.matchAll(new RegExp(dimension + '\\s+' + pattern + '\\b', 'gi'))];
    const after = [...text.matchAll(new RegExp('\\b' + pattern + '\\s*[:=]?\\s*' + dimension, 'gi'))];
    set(field, [...before, ...after].map(match => basketDimensions(match[1])).filter(Boolean));
  }
  if (details.basketSize || basketKitPattern.test(text)) {
    details.basket = true;
    details.kind ??= 'drawer';
  }
  set('pulloutSlide', numbers(new RegExp(
    '\\b(\\d{1,2})\\s*' + inch + '\\s+(?:bottle\\s+)?pull[ -]?out\\s+channels?\\b', 'gi',
  ), 60).filter(value => value > 0));
  if (details.pulloutSize || details.pulloutSlide || bottlePulloutPattern.test(text)) {
    details.pullout = true;
    details.kind ??= 'base';
  }
  if (/\bmicrowave\s+(?:shelf\s+)?brackets?\b/i.test(text)) details.microwave = true;
}

function description(field, value) {
  if (field === 'kind') return kinds[value];
  if (field === 'width' || field === 'depth' || field === 'height') return value + ' mm';
  if (field === 'slide' || field === 'pulloutSlide') return value + '″';
  if (field === 'drawerSystem' || field === 'hinge') return fittingNames[value];
  if (field === 'microwave' || field === 'basket' || field === 'pullout') return 'Include';
  return value;
}

export function applyCabinetScan(module, result) {
  const updated = { ...module };
  const warnings = [...result.warnings];
  const readings = [];
  for (const [field, value] of Object.entries(result.details)) {
    const old = updated[field];
    const empty = old === '' || old === undefined ||
      (field === 'kind' && old === 'unknown') ||
      (field === 'drawerSystem' && !module.slide && old === 'slides') ||
      ((field === 'microwave' || field === 'basket' || field === 'pullout') && old === false);
    const display = propertyLabels[field] + ' · ' + description(field, value);
    readings.push(display);
    if (!module.confirmed && empty) updated[field] = value;
    else if (old !== value) warnings.push('Check ' + display + ' against the current value.');
  }
  updated.ocr = { evidence: result.evidence, readings, warnings };
  return updated;
}

export function locateCabinetLabels(lines, bounds) {
  return scanLabels(lines).map(label => ({
    ...label,
    x: bounds.x + (label.box[0] + label.box[2]) / 2 / bounds.width * bounds.w,
    y: bounds.y + (label.box[1] + label.box[3]) / 2 / bounds.height * bounds.h,
  }));
}

export function cabinetFromLabel(label) {
  const draft = { ...newModule(label.id), x: label.x, y: label.y, confidence: label.line.confidence };
  return applyCabinetScan(draft, readCabinet([label.line], label.id));
}

// Find closed outlines from ink strokes on the photographed page, including sloped edges.
// A cabinet callout can identify the outline, but is not required to propose one.
export function findCabinetAreas(canvas, labels, bounds, { includeAlternatives = false } = {}) {
  const reduced = document.createElement('canvas');
  const scale = Math.min(1, 800 / Math.max(canvas.width, canvas.height));
  reduced.width = Math.max(1, Math.round(canvas.width * scale));
  reduced.height = Math.max(1, Math.round(canvas.height * scale));
  const ctx = reduced.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(canvas, 0, 0, reduced.width, reduced.height);
  const { width, height, data } = ctx.getImageData(0, 0, reduced.width, reduced.height);
  const ink = inkMask(data, width, height, includeAlternatives ? 16 : 22);
  const across = strokeSegments(width, height, (x, y) =>
    ink[y * width + x] || (y > 0 && ink[(y - 1) * width + x]) || (y + 1 < height && ink[(y + 1) * width + x]));
  const down = strokeSegments(height, width, (y, x) =>
    ink[y * width + x] || (x > 0 && ink[y * width + x - 1]) || (x + 1 < width && ink[y * width + x + 1]));
  const local = labels.map(label => ({
    id: label.id,
    x: (label.x - bounds.x) / bounds.w * width,
    y: (label.y - bounds.y) / bounds.h * height,
  }));
  const normalize = box => ({
    x: bounds.x + box.x / width * bounds.w, y: bounds.y + box.y / height * bounds.h,
    w: box.w / width * bounds.w, h: box.h / height * bounds.h,
  });
  const areas = new Map();
  const labelled = [];
  for (const { id, x, y } of local) {
    const box = outlineAround(x, y, across, down, width, height);
    if (!box || local.some(other => other.id !== id && inside(box, other.x, other.y))) continue;
    areas.set(id, normalize(box));
    labelled.push(box);
  }
  const candidates = new Map();
  const alternativeBoxes = new Map();
  const collect = includeAlternatives ? box => {
    if (box.w * box.h < width * height * .004) return;
    const key = [box.x, box.y, box.w, box.h].map(value => Math.round(value / 5)).join(',');
    const existing = alternativeBoxes.get(key);
    if (existing) existing.votes++;
    else alternativeBoxes.set(key, { box, votes: 1 });
  } : undefined;
  for (let y = .06; y < .96; y += .045) {
    for (let x = .06; x < .96; x += .045) {
      const box = outlineAround(x * width, y * height, across, down, width, height, collect);
      if (!box || box.w * box.h < width * height * .005 || labelled.some(other => overlapsBox(box, other))) continue;
      const key = [box.x, box.y, box.w, box.h].map(value => Math.round(value / 4)).join(',');
      const candidate = candidates.get(key);
      if (candidate) candidate.votes++;
      else candidates.set(key, { box, votes: 1 });
    }
  }
  const accepted = [];
  for (const { box } of [...candidates.values()].sort((a, b) => b.votes - a.votes)) {
    if (!accepted.some(other => overlapsBox(box, other))) accepted.push(box);
    if (accepted.length === 24) break;
  }
  const alternatives = [...alternativeBoxes.values()].sort((a, b) => b.votes - a.votes).slice(0, 180)
    .map(({ box, votes }) => ({
      area: normalize(box), votes,
      rowDividers: dividerPositions(across, box.x, box.w, box.y, box.h),
      columnDividers: dividerPositions(down, box.y, box.h, box.x, box.w),
    }));
  return { areas, unlabelled: accepted.map(normalize), alternatives };
}

function inside(area, x, y) {
  return x > area.x && x < area.x + area.w && y > area.y && y < area.y + area.h;
}

export function overlapsBox(a, b) {
  const w = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
  const h = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
  return w > 0 && h > 0 && w * h > Math.min(a.w * a.h, b.w * b.h) * .3;
}

function inkMask(data, width, height, threshold) {
  const stride = width + 1;
  const sums = new Uint32Array(stride * (height + 1));
  for (let y = 0; y < height; y++) {
    let row = 0;
    for (let x = 0; x < width; x++) {
      row += data[4 * (y * width + x)];
      sums[(y + 1) * stride + x + 1] = sums[y * stride + x + 1] + row;
    }
  }
  const mask = new Uint8Array(width * height);
  for (let y = 0; y < height; y++) {
    const top = Math.max(0, y - 9);
    const bottom = Math.min(height, y + 10);
    for (let x = 0; x < width; x++) {
      const left = Math.max(0, x - 9);
      const right = Math.min(width, x + 10);
      const sum = sums[bottom * stride + right] - sums[top * stride + right] -
        sums[bottom * stride + left] + sums[top * stride + left];
      const i = y * width + x;
      mask[i] = data[4 * i] + threshold < sum / ((right - left) * (bottom - top));
    }
  }
  return mask;
}

const lineAt = (line, along) => line.position + line.slope * along;

function dividerPositions(lines, start, span, edge, depth) {
  const dividers = [];
  for (const line of lines) {
    if (line.start > start + 8 || line.end < start + span - 8) continue;
    const position = lineAt(line, start + span / 2);
    const margin = Math.max(6, depth * .09);
    if (position < edge + margin || position > edge + depth - margin ||
        dividers.some(other => Math.abs(other - position) < margin)) continue;
    dividers.push(position);
  }
  return dividers.sort((a, b) => a - b).map(position => (position - edge) / depth);
}

function strokeSegments(length, rows, ink) {
  const segments = [];
  const minimum = Math.max(22, length * .048);
  for (let step = -7; step <= 7; step++) {
    const slope = step * .04;
    const offset = Int16Array.from({ length }, (_, i) => Math.round(i * slope));
    const skew = offset[length - 1];
    for (let position = -Math.max(0, skew); position < rows - Math.min(0, skew); position++) {
      let start = -1;
      let end = -1;
      let pixels = 0;
      const save = () => {
        const span = end - start + 1;
        if (span >= minimum && pixels >= span * .77) segments.push({ start, end, position, slope, span, pixels });
      };
      for (let i = 0; i < length; i++) {
        const row = position + offset[i];
        if (row < 0 || row >= rows || !ink(i, row)) continue;
        if (start === -1 || i - end > 5) {
          if (start !== -1) save();
          start = i;
          pixels = 0;
        }
        pixels++;
        end = i;
      }
      if (start !== -1) save();
    }
  }

  const distinct = [];
  for (const segment of segments.sort((a, b) => b.pixels - a.pixels)) {
    if (distinct.length >= 140) break;
    const overlaps = candidate => {
      const start = Math.max(candidate.start, segment.start);
      const end = Math.min(candidate.end, segment.end);
      return end - start + 1 >= segment.span * .7 &&
        Math.abs(lineAt(candidate, start) - lineAt(segment, start)) <= 6 &&
        Math.abs(lineAt(candidate, end) - lineAt(segment, end)) <= 6;
    };
    if (!distinct.some(overlaps)) distinct.push(segment);
  }
  return distinct;
}

function outlineAround(x, y, across, down, width, height, collect) {
  const near = (segments, axis, along, side) => segments
    .filter(line => along >= line.start - 8 && along <= line.end + 8 && (lineAt(line, along) - axis) * side > 7)
    .sort((a, b) => Math.abs(lineAt(a, along) - axis) - Math.abs(lineAt(b, along) - axis)).slice(0, 5);
  const covered = (line, point) => line.start - 10 <= point && point <= line.end + 10;
  const corner = (horizontal, vertical) => {
    const px = (vertical.position + vertical.slope * horizontal.position) / (1 - vertical.slope * horizontal.slope);
    const py = lineAt(horizontal, px);
    if (covered(horizontal, px) && covered(vertical, py)) return { x: px, y: py };
  };
  const top = near(across, y, x, -1);
  const bottom = near(across, y, x, 1);
  const left = near(down, x, y, -1);
  const right = near(down, x, y, 1);
  let best;
  for (const a of top) for (const b of bottom) {
    const y1 = lineAt(a, x);
    const h = lineAt(b, x) - y1;
    if (h < 22 || h > height * .65) continue;
    for (const c of left) for (const d of right) {
      const x1 = lineAt(c, y);
      const w = lineAt(d, y) - x1;
      if (w < 22 || w > width * .7) continue;
      const topLeft = corner(a, c);
      const topRight = corner(a, d);
      const bottomLeft = corner(b, c);
      const bottomRight = corner(b, d);
      if (!topLeft || !topRight || !bottomLeft || !bottomRight) continue;
      // Average the opposite corners so every seed in this outline gives the same box.
      const leftX = Math.max(0, (topLeft.x + bottomLeft.x) / 2);
      const rightX = Math.min(width, (topRight.x + bottomRight.x) / 2);
      const topY = Math.max(0, (topLeft.y + topRight.y) / 2);
      const bottomY = Math.min(height, (bottomLeft.y + bottomRight.y) / 2);
      const box = { x: leftX, y: topY, w: rightX - leftX, h: bottomY - topY };
      if (box.w < 22 || box.h < 22) continue;
      collect?.(box);
      if (!best || box.w * box.h < best.w * best.h) best = box;
    }
  }
  return best;
}
