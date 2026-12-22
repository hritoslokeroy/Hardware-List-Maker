import { baseKinds, basketKitPattern, bottlePulloutPattern, kinds, newModule } from './hardware.js';

const measures = ['width', 'depth', 'height'];
const code = String.raw`[CP]\s*[-–.]?\s*\d{1,3}`;
const number = String.raw`\d{1,5}(?:[.,]\d+)?`;
const rowNumber = String.raw`(?:\d{1,5}\s+)?`;
const sizeLine = new RegExp(
  '^' + rowNumber + '(' + code + ')\\s+(' + number + ')\\s*[×x]\\s*(' + number + ')\\s*[×x]\\s*(' + number + ')(?:\\s*mm)?$', 'i',
);
const partLine = new RegExp(
  '^' + rowNumber + '(' + code + ')\\s+(?:(.+?)\\s+)?(' + number + ')\\s+(' + number + ')\\s+(\\d{1,4})$', 'i',
);
const rowStart = new RegExp('^' + rowNumber + code + '(?:\\s|$)', 'i');
const quantityHeading = /qty|quantity/i;

const dimension = value => Number.isFinite(value) && value > 0 && value <= 15000;
const text = (value, limit) => typeof value === 'string' ? value.trim().slice(0, limit) : '';
const decimal = value => Number(value.replace(',', '.'));

export function cutListId(value) {
  const match = /^([CP])\s*[-–.]?\s*(\d{1,3})$/i.exec(String(value ?? '').trim());
  return match && Number(match[2]) > 0 ? match[1].toUpperCase() + '-' + Number(match[2]) : '';
}

function pageLines(tokens) {
  const rows = [];
  const ordered = tokens.filter(token => token.text.trim()).sort((a, b) => b.y - a.y);
  for (const token of ordered) {
    const previous = rows.at(-1);
    if (previous && previous.y - token.y <= 2) previous.tokens.push(token);
    else rows.push({ y: token.y, tokens: [token] });
  }
  const lines = rows.map(row => ({
    y: row.y,
    text: row.tokens.sort((a, b) => a.x - b.x).map(token => token.text).join(' ').trim().replace(/\s+/g, ' '),
  }));
  for (const [index, line] of lines.entries()) {
    line.heading = tableHeading(line, [lines[index - 1], lines[index + 1]]);
  }
  return lines;
}

function tableHeading(line, neighbours) {
  if (!/cabinet.*part/i.test(line.text)) return null;
  // Narrow Excel columns can put the first part of CUT_LENGTH and CUT_WIDTH
  // on a separate line. Qty may be on either line of the same header.
  const adjacent = neighbours.filter(other => other && Math.abs(line.y - other.y) <= 24 && !rowStart.test(other.text));
  const heading = [line, ...adjacent].map(other => other.text.replaceAll('_', ' ')).join(' ');
  if (!/leng(?:th)?\b/i.test(heading) || !/wid(?:th)?\b/i.test(heading)) return null;
  return { hasQuantity: quantityHeading.test(heading) };
}

function joinQuantityPages(pages) {
  let split = false;
  const partPages = [];
  const quantityPages = [];
  for (const lines of pages) {
    const parts = [];
    for (const line of lines) {
      if (line.heading) split = !line.heading.hasQuantity;
      else if (split && rowStart.test(line.text) && !sizeLine.test(line.text)) parts.push(line);
    }
    if (parts.length) partPages.push(parts);

    const entries = lines.filter(line => !/^(?:page\s+\d+|qty|quantity)$/i.test(line.text));
    if (entries.length && entries.every(line => /^\d{1,4}$/.test(line.text))) quantityPages.push(entries);
  }
  if (!partPages.length) return;

  // Excel can print the Qty column to its own pages. Pair the pages in
  // print order and require a matching baseline for every row.
  if (partPages.length !== quantityPages.length || partPages.some((parts, index) => {
    const quantities = quantityPages[index];
    return parts.length !== quantities.length ||
      parts.some((part, row) => Math.abs(part.y - quantities[row].y) > 2);
  })) {
    throw new Error('Could not match the separate quantity pages to the part rows. Export the cut list with all columns on the same page width.');
  }
  partPages.forEach((parts, index) => parts.forEach((part, row) => {
    part.text += ' ' + quantityPages[index][row].text;
  }));
}

export function parseCutList(pages, name) {
  const cabinets = new Map();
  const panels = [];
  const warnings = [];
  let inTable = false;
  let skippedRows = 0;
  let hasText = false;
  const entry = id => {
    if (!cabinets.has(id)) cabinets.set(id, { id, dimensions: {}, parts: [], warnings: [] });
    return cabinets.get(id);
  };
  const textPages = pages.map(pageLines);
  joinQuantityPages(textPages);
  for (const [index, lines] of textPages.entries()) {
    hasText ||= lines.length > 0;
    for (const { text: line, heading } of lines) {
      if (heading) {
        inTable = true;
        continue;
      }
      const size = sizeLine.exec(line);
      if (size) {
        const id = cutListId(size[1]);
        const values = size.slice(2).map(decimal);
        if (id.startsWith('C-') && values.every(dimension)) {
          const cabinet = entry(id);
          for (const [position, field] of measures.entries()) {
            const value = values[position];
            if (cabinet.dimensions[field] && cabinet.dimensions[field] !== value) {
              delete cabinet.dimensions[field];
              cabinet.warnings.push('Conflicting overall ' + field + ' entries in the cut list.');
            } else if (!cabinet.warnings.some(warning => warning.includes('overall ' + field))) {
              cabinet.dimensions[field] = value;
            }
          }
        }
        continue;
      }
      if (!inTable || !rowStart.test(line)) continue;
      const part = partLine.exec(line);
      const id = cutListId(part?.[1]);
      const length = part && decimal(part[3]);
      const width = part && decimal(part[4]);
      const quantity = Number(part?.[5]);
      if (!id || !dimension(length) || !dimension(width) || quantity < 1) {
        skippedRows++;
        continue;
      }
      const row = { name: text(part[2], 120) || 'Unnamed panel', length, width, quantity, page: index + 1 };
      if (id.startsWith('P-')) panels.push({ id, ...row });
      else entry(id).parts.push(row);
    }
  }
  if (!cabinets.size) {
    throw new Error(hasText
      ? 'No cabinet rows were found. Use a cut list with cabinet IDs, part names, cut length, cut width and quantity.'
      : 'This PDF has no selectable text. Export the cut list from Excel or your cutting software as a text PDF.');
  }
  if (skippedRows) warnings.push(skippedRows + ' cabinet or panel rows could not be read.');
  return {
    name: text(name, 160), cabinets: [...cabinets.values()].sort((a, b) => a.id.localeCompare(b.id, undefined, { numeric: true })),
    panels, warnings,
  };
}

export function normalizeCutListEvidence(value) {
  if (!value || typeof value !== 'object') return undefined;
  const id = cutListId(value.id);
  if (!id.startsWith('C-')) return undefined;
  const dimensions = Object.fromEntries(measures.filter(key => dimension(value.dimensions?.[key]))
    .map(key => [key, value.dimensions[key]]));
  const parts = Array.isArray(value.parts) ? value.parts.slice(0, 1000).flatMap(part => {
    if (!part || !dimension(part.length) || !dimension(part.width) ||
        !Number.isSafeInteger(part.quantity) || part.quantity < 1 || part.quantity > 9999) return [];
    return [{
      name: text(part.name, 120) || 'Unnamed panel', length: part.length, width: part.width, quantity: part.quantity,
      page: Number.isSafeInteger(part.page) && part.page > 0 ? part.page : 1,
    }];
  }) : [];
  const warnings = Array.isArray(value.warnings) ? value.warnings.slice(0, 30).map(item => text(item, 300)).filter(Boolean) : [];
  return { id, dimensions, parts, warnings };
}

function partCounts(parts) {
  const count = pattern => parts.reduce((sum, part) => sum + (pattern.test(part.name) ? part.quantity : 0), 0);
  return {
    doors: count(/\bdoors?\b/i), shelves: count(/\b(?:shelf|shelves)\b(?!\s*bracket)/i),
    drawerBottoms: count(/\bdrawer\s+bottom\b/i), drawerBacks: count(/\bdrawer\s+back\b/i),
    fixedShelves: count(/\bfixed\s+shelf\b/i),
  };
}

export function cutListFittingCandidate(cabinet, { includeUnplaced = false } = {}) {
  const parts = cabinet.cutList?.parts;
  if (!parts?.length || (!includeUnplaced && cabinet.unplaced) || cabinet.confirmed || cabinet.sketchGenerated === false) return '';
  const { doors, shelves, drawerBottoms, drawerBacks } = partCounts(parts);
  if (cabinet.kind === 'drawer' && cabinet.drawerSystem === 'slides' && !cabinet.basket && !cabinet.pullout &&
      cabinet.doors === 0 && doors === cabinet.drawers) {
    if (doors >= 2 && drawerBottoms === doors && drawerBacks === doors) return 'tandem';
    if (doors === 3) return 'basket';
  }
  if (cabinet.kind === 'base' && cabinet.fullVerticals === 2 && cabinet.doors === 1 &&
      !cabinet.drawers && !cabinet.basket && doors === 1 && !shelves) {
    const front = parts.find(part => /\bdoors?\b/i.test(part.name));
    if (front.width <= 360 && front.length >= 1.8 * front.width) return 'pullout';
  }
  return '';
}

function fromParts(entry) {
  const { doors, shelves, drawerBottoms, drawerBacks, fixedShelves } = partCounts(entry.parts);
  const details = {};
  const warnings = [...entry.warnings];
  const sidePanels = entry.parts.filter(part => /\b(?:left|right)\s+side\s+panel\b/i.test(part.name));
  const fullSides = sidePanels.some(part => /^left\b/i.test(part.name)) &&
    sidePanels.some(part => /^right\b/i.test(part.name));
  const depth = entry.dimensions.depth || (fullSides && Math.max(...sidePanels.map(part => part.width)));
  const plainFronts = entry.parts.filter(part => /^plain\s+door$/i.test(part.name));
  const frontCount = plainFronts.reduce((sum, part) => sum + part.quantity, 0);
  const sideHeight = Math.max(0, ...sidePanels.map(part => part.length));
  const stackedFronts = fullSides && depth >= 400 && frontCount === doors && doors >= 3 &&
    new Set(plainFronts.map(part => part.length)).size >= 3 &&
    plainFronts.every(part => part.length < sideHeight * .5 && Math.abs(part.width - plainFronts[0].width) <= 4) &&
    plainFronts.reduce((sum, part) => sum + part.length * part.quantity, 0) <= sideHeight * 1.03;
  if (drawerBottoms || drawerBacks || stackedFronts) {
    details.kind = 'drawer';
    if (drawerBottoms && drawerBacks && drawerBottoms !== drawerBacks) {
      warnings.push('Drawer bottoms and backs have different quantities. Check the drawer count.');
    } else {
      details.drawers = drawerBottoms || drawerBacks || frontCount;
      if (doors === details.drawers) {
        details.doors = 0;
        warnings.push('The cut list has one front per drawer. Check that these fronts use runners.');
      }
    }
    if (stackedFronts) warnings.push('Short fronts of the same width suggest a drawer or basket stack. Check the fitting system.');
    if (doors && details.doors === undefined) warnings.push('Check which front parts are drawer fascias and which are doors.');
  } else {
    if (doors) details.doors = doors;
    if (doors && depth >= 180 && depth <= 360) {
      details.kind = 'wall';
      warnings.push('Wall cabinet suggested from the shallow depth. Check its mounting.');
    } else if (doors && depth >= 450) {
      details.kind = 'base';
      warnings.push('Base cabinet suggested from the deeper side panels. Check the door or pullout fitting.');
    }
  }
  if (shelves) details.shelves = shelves;
  if (fixedShelves) warnings.push('Check which of the ' + fixedShelves + ' fixed shelves use shelf-bottom fittings.');
  if (fullSides) details.fullVerticals = 2;
  const partNames = entry.parts.map(part => part.name).join('\n');
  if (basketKitPattern.test(partNames)) {
    details.basket = true;
    details.kind ??= 'drawer';
  }
  if (bottlePulloutPattern.test(partNames)) {
    details.pullout = true;
    details.kind ??= 'base';
    if (doors === 1) details.doors = 0;
  }
  const tandem = /\btandem\b/i.test(partNames);
  const metabox = /\bmetabox\b/i.test(partNames);
  if (tandem !== metabox) details.drawerSystem = tandem ? 'tandem' : 'metabox';
  for (const field of measures) {
    const value = entry.dimensions[field];
    if (Number.isSafeInteger(value)) details[field] = value;
    else if (value) warnings.push('Check the fractional overall ' + field + ' before entering a whole millimetre value.');
  }
  return { details, warnings };
}

export function isUnidentifiedOutline(cabinet) {
  return !cabinet.confirmed && cabinet.sketchGenerated !== false && (cabinet.sketchOutline ??
    (cabinet.kind === 'unknown' && /^Outline suggested from the (?:photo|image)\./.test(cabinet.note ?? '')));
}

export function applyCutList(cabinets, cutList, sketchHints = new Map(), linkedIds = new Set()) {
  const modules = cabinets.filter(cabinet => !isUnidentifiedOutline(cabinet) || linkedIds.has(cabinet.id))
    .map(cabinet => ({ ...cabinet }));
  const byId = new Map(modules.map(cabinet => [cabinet.cutList?.id || cutListId(cabinet.id), cabinet]));
  const entries = new Map(cutList.cabinets.map(entry => [entry.id, entry]));
  for (const entry of cutList.cabinets) {
    const hint = sketchHints.get(entry.id);
    const { details, warnings } = fromParts(entry);
    const measuresFromSketch = { width: hint?.width, depth: hint?.depth, height: hint?.height };
    for (const field of measures) {
      const value = measuresFromSketch[field];
      if (!value) continue;
      if (details[field] && details[field] !== value) warnings.push(
        'Sketch ' + field + ' appears to be ' + value + ' mm. The cut list gives ' + details[field] + ' mm.',
      );
      else if (!details[field]) details[field] = value;
    }
    if (hint) {
      for (const field of ['kind', 'name', 'note', 'drawerSystem', 'hardwareUnits', 'frameVerticals', 'pullout']) {
        if (hint[field] !== undefined) details[field] = hint[field];
      }
      if (hint.pullout) {
        details.doors = 0;
        warnings.push('The sketch shows a bottle pullout. Enter its size and channel length from the fitting specification.');
      }
      if (hint.linkedTo && entries.has(hint.linkedTo)) details.doors = 0;
      if (hint.linkedFrom && entries.has(hint.linkedFrom)) {
        details.doors = (details.doors || 0) + partCounts(entries.get(hint.linkedFrom).parts).doors;
      }
    }
    if (!baseKinds.has(details.kind) && details.kind !== undefined) delete details.fullVerticals;
    const current = byId.get(entry.id);
    if (current?.pullout && current.doors === 0 && details.doors === 1) details.doors = 0;
    const automatic = current && !current.confirmed &&
      (current.sketchGenerated ?? (current.unplaced || /^Outline suggested from the (?:photo|image)\./.test(current.note ?? '')));
    const cabinet = current ?? { ...newModule(entry.id), unplaced: !hint?.area };
    if (hint?.area && (!current || cabinet.unplaced || automatic)) {
      cabinet.area = hint.area;
      cabinet.unplaced = false;
    }
    let changed = false;
    for (const [field, value] of Object.entries(details)) {
      const prior = cabinet[field];
      const canFill = prior === undefined || prior === '' ||
        (field === 'kind' && prior === 'unknown') ||
        (field === 'drawerSystem' && prior === 'slides' && (!current || automatic && !cabinet.slide)) ||
        ((field === 'basket' || field === 'pullout') && prior === false && (!current?.cutList || automatic));
      const replaceReading = automatic && (hint?.[field] !== undefined || entry.dimensions[field] !== undefined ||
        ['doors', 'drawers', 'shelves'].includes(field));
      if ((canFill || replaceReading) && !cabinet.confirmed) {
        if (replaceReading && prior !== '' && prior !== undefined && prior !== value && measures.includes(field)) {
          warnings.push('The sketch scan read ' + prior + ' mm for ' + field + '. Check the updated measurement.');
        }
        cabinet[field] = value;
        changed ||= prior !== value;
      } else if (prior !== value && (measures.includes(field) || field === 'kind' || field === 'doors' ||
          field === 'drawers' || field === 'shelves')) {
        warnings.push('Check ' + (field === 'kind' ? kinds[value] : value + ' for ' + field) + ' against the current draft.');
      }
    }
    if (changed) cabinet.confirmed = false;
    cabinet.sketchOutline = false;
    cabinet.cutList = { id: entry.id, dimensions: entry.dimensions, parts: entry.parts, warnings: [...new Set(warnings)] };
    if (!current) modules.push(cabinet);
  }
  return modules.sort((a, b) => Number(Boolean(b.cutList)) - Number(Boolean(a.cutList)) ||
    (a.cutList && b.cutList ? a.cutList.id.localeCompare(b.cutList.id, undefined, { numeric: true }) : 0));
}
