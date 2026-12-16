import { basketDimensions, kinds, newModule } from './hardware.js';

const idPattern = /\bC\s*[-–.:]?\s*(\d{1,3})\b/gi;
const inch = '(?:["″”]|in(?:ches)?\\b)';
const dimension = '(\\d{1,2}(?:\\.\\d+)?\\s*[x×]\\s*\\d{1,2}(?:\\.\\d+)?)';
const propertyLabels = {
  kind: 'Cabinet type', width: 'Width', depth: 'Depth', doors: 'Doors', drawers: 'Drawers',
  shelves: 'Shelves', handles: 'Handles', hinge: 'Hinge type', slide: 'Drawer hardware length',
  drawerSystem: 'Drawer hardware', basketSize: 'Basket size', pulloutSize: 'Bottle pullout size',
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
    ['wall', /\b(?:wall|overhead)\s+(?:cabinet|unit)\b/i],
    ['drawer', /\b3\s*D\b(?!\s*basket)|\b(?:drawer\s+(?:stack|unit)|tandem)\b/i],
    ['base', /\bbase\s+(?:cabinet|unit)\b/i],
    ['appliance', /\b(?:appliance\s+space|open\s+microwave\s+shelf)\b/i],
  ];
  details.kind = kindRules.find(([, pattern]) => pattern.test(text))?.[0];
  if (!details.kind && details.drawers > 0 && !details.doors) details.kind = 'drawer';
  if (!details.kind) delete details.kind;

  for (const [field, names] of [['width', 'width|w'], ['depth', 'depth|dep|dip|d']]) {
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
  set('drawerSystem', drawerParts.map(match => {
    const type = match[2].toLowerCase();
    return type.startsWith('channel') ? 'slides' : type;
  }));

  for (const [field, pattern] of [
    ['basketSize', '(?:3d\\s+basket|basket\\s+(?:kit|set))'],
    ['pulloutSize', '(?:3[- ]shelf\\s+)?bottle\\s+pull[ -]?out'],
  ]) {
    const before = [...text.matchAll(new RegExp(dimension + '\\s+' + pattern + '\\b', 'gi'))];
    const after = [...text.matchAll(new RegExp('\\b' + pattern + '\\s*[:=]?\\s*' + dimension, 'gi'))];
    set(field, [...before, ...after].map(match => basketDimensions(match[1])).filter(Boolean));
  }
  if (details.basketSize) details.basket = true;
  set('pulloutSlide', numbers(new RegExp(
    '\\b(\\d{1,2})\\s*' + inch + '\\s+(?:bottle\\s+)?pull[ -]?out\\s+channels?\\b', 'gi',
  ), 60).filter(value => value > 0));
  if (/\bmicrowave\s+(?:shelf\s+)?brackets?\b/i.test(text)) details.microwave = true;
}

function description(field, value) {
  if (field === 'kind') return kinds[value];
  if (field === 'width' || field === 'depth') return value + ' mm';
  if (field === 'slide' || field === 'pulloutSlide') return value + '″';
  if (field === 'drawerSystem' || field === 'hinge') return fittingNames[value];
  if (field === 'microwave') return 'Include';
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
      (field === 'microwave' && old === false) || (field === 'basket' && old === false);
    if (field === 'basket') {
      if (!module.confirmed && empty && updated.basketSize === result.details.basketSize) updated.basket = value;
      continue;
    }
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

// Find long ink strokes in a reduced image. Four connected strokes must surround a label
// before the app suggests a cabinet area. Users can replace the area on irregular sketches.
export function findCabinetAreas(canvas, labels, bounds) {
  const reduced = document.createElement('canvas');
  const scale = Math.min(1, 600 / Math.max(canvas.width, canvas.height));
  reduced.width = Math.max(1, Math.round(canvas.width * scale));
  reduced.height = Math.max(1, Math.round(canvas.height * scale));
  const ctx = reduced.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(canvas, 0, 0, reduced.width, reduced.height);
  const { width, height, data } = ctx.getImageData(0, 0, reduced.width, reduced.height);
  const gray = new Uint8Array(width * height);
  for (let i = 0; i < gray.length; i++) gray[i] = data[4 * i];
  const across = strokeSegments(width, height, (x, y) => gray[y * width + x] < 134);
  const down = strokeSegments(height, width, (y, x) => gray[y * width + x] < 134);
  const local = labels.map(label => ({
    id: label.id,
    x: (label.x - bounds.x) / bounds.w * width,
    y: (label.y - bounds.y) / bounds.h * height,
  }));
  const areas = new Map();
  for (const { id, x, y } of local) {
    const box = outlineAround(x, y, across, down, width, height);
    if (!box || local.some(other => other.id !== id && inside(box, other.x, other.y))) continue;
    areas.set(id, {
      x: bounds.x + box.x / width * bounds.w, y: bounds.y + box.y / height * bounds.h,
      w: box.w / width * bounds.w, h: box.h / height * bounds.h,
    });
  }
  const unlabelled = [];
  if (labels.length === 0) {
    const candidates = new Map();
    for (let y = .10; y < .95; y += .07) {
      for (let x = .10; x < .95; x += .07) {
        const box = outlineAround(x * width, y * height, across, down, width, height);
        if (!box || box.w * box.h < width * height * .012) continue;
        candidates.set([box.x, box.y, box.w, box.h].join(','), box);
      }
    }
    const size = box => box.w * box.h;
    const intersects = (a, b) => {
      const w = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
      const h = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
      return w > 0 && h > 0 && w * h > Math.min(size(a), size(b)) * .18;
    };
    const accepted = [];
    for (const box of [...candidates.values()].sort((a, b) => size(b) - size(a))) {
      if (!accepted.some(other => intersects(box, other))) accepted.push(box);
      if (accepted.length === 24) break;
    }
    for (const box of accepted) unlabelled.push({
      x: bounds.x + box.x / width * bounds.w, y: bounds.y + box.y / height * bounds.h,
      w: box.w / width * bounds.w, h: box.h / height * bounds.h,
    });
  }
  return { areas, unlabelled };
}

function inside(area, x, y) {
  return x > area.x && x < area.x + area.w && y > area.y && y < area.y + area.h;
}

function strokeSegments(length, rows, ink) {
  const segments = [];
  const minimum = Math.max(16, length * .065);
  for (let position = 0; position < rows; position++) {
    let start = -1;
    let end = -1;
    let pixels = 0;
    const save = () => {
      const span = end - start + 1;
      if (span >= minimum && pixels >= span * .77) segments.push({ start, end, position, span });
    };
    for (let i = 0; i < length; i++) {
      if (!ink(i, position)) continue;
      if (start === -1 || i - end > 4) {
        if (start !== -1) save();
        start = i;
        pixels = 0;
      }
      pixels++;
      end = i;
    }
    if (start !== -1) save();
  }

  const distinct = [];
  for (const segment of segments.sort((a, b) => b.span - a.span)) {
    if (distinct.length >= 120) break;
    const overlaps = candidate => Math.abs(candidate.position - segment.position) <= 4 &&
      Math.min(candidate.end, segment.end) - Math.max(candidate.start, segment.start) >= segment.span * .75;
    if (!distinct.some(overlaps)) distinct.push(segment);
  }
  return distinct;
}

function outlineAround(x, y, across, down, width, height) {
  const near = (segments, axis, label, side) => segments
    .filter(line => label >= line.start - 5 && label <= line.end + 5 && (line.position - axis) * side > 7)
    .sort((a, b) => Math.abs(a.position - axis) - Math.abs(b.position - axis)).slice(0, 5);
  const covered = (line, start, end) => line.start - 8 <= start && line.end + 8 >= end;
  const top = near(across, y, x, -1);
  const bottom = near(across, y, x, 1);
  const left = near(down, x, y, -1);
  const right = near(down, x, y, 1);
  let best;
  for (const a of top) for (const b of bottom) {
    const h = b.position - a.position;
    if (h < 19 || h > height * .7) continue;
    for (const c of left) for (const d of right) {
      const w = d.position - c.position;
      if (w < 19 || w > width * .75 || (best && w * h >= best.w * best.h)) continue;
      if (covered(a, c.position, d.position) && covered(b, c.position, d.position) &&
          covered(c, a.position, b.position) && covered(d, a.position, b.position)) {
        best = { x: c.position, y: a.position, w, h };
      }
    }
  }
  return best;
}
