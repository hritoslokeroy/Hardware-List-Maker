export const kinds = {
  base: 'Base cabinet',
  corner: 'Corner cabinet',
  drawer: 'Drawer stack',
  sink: 'Sink cabinet',
  wall: 'Wall cabinet',
  appliance: 'Appliance space',
  unknown: 'Needs classification',
};

export const initialRules = [
  { source: 'standard', item: '0° hinge', unit: 'pair', rate: 1 },
  { source: 'right', item: '90° hinge', unit: 'pair', rate: 1 },
  { source: 'wide', item: '180° hinge', unit: 'pair', rate: 1 },
  { source: 'offset', item: '8 hinge', unit: 'pair', rate: 1 },
  { source: 'handles', item: '6″ handle', unit: 'pc', rate: 1 },
  { source: 'shelves', item: 'Shelf support', unit: 'pc', rate: 4 },
  { source: 'slides', item: '{length}″ drawer channel', unit: 'pair', rate: 1 },
  { source: 'tandem', item: '{length}″ tandem basket', unit: 'pair', rate: 1 },
  { source: 'metabox', item: '{length}″ Metabox channel', unit: 'pair', rate: 1 },
  { source: 'microwave', item: 'Microwave shelf bracket', unit: 'pair', rate: 1 },
];

export const sources = {
  standard: 'Door with 0° hinge',
  right: 'Door with 90° hinge',
  wide: 'Door with 180° hinge',
  offset: 'Door with 8 hinge',
  handles: 'Handle',
  shelves: 'Shelf',
  slides: 'Drawer with standard channels',
  tandem: 'Drawer with tandem hardware',
  metabox: 'Drawer with Metabox hardware',
  microwave: 'Microwave shelf bracket set',
  modules: 'Cabinet',
};

export const sampleReference = [
  ['17 × 20 basket, 4″ plain', 1, 'pc'], ['17 × 20 basket, 6″ plain', 1, 'pc'],
  ['17 × 20 basket, 8″ Thali', 1, 'pc'], ['PVC cutlery tray', 1, 'pc'],
  ['20″ drawer channel', 3, 'pair'], ['1 × 1 L bracket', 20, 'pc'],
  ['Shelf support', 8, 'pc', 'Check handwritten description'],
  ['6″ handle', 4, 'pc', 'Check the separate “+18 pc” note'],
  ['PVC corner', 8, 'pc'], ['180° hinge', 1, 'pair'], ['90° hinge', 1, 'pair'],
  ['0° hinge', 8, 'pair'], ['Microwave shelf bracket', 1, 'pair'],
  ['50 mm fastener', 18, 'pc', 'Check handwritten quantity'],
  ['30 mm fastener', 42, 'pc'], ['36 mm fastener', 42, 'pc'],
  ['25 mm fastener', 36, 'pc'], ['5/8″ screw', 180, 'pc'],
  ['Aralight', 1, 'pc', 'Check product name'], ['Hetex', 1, 'pc', 'Check product name'],
];

export function newModule(id = '') {
  return {
    id, name: '', kind: 'unknown', width: '', doors: '', drawers: '', shelves: '',
    handles: '', slide: '', drawerSystem: 'slides', hinge: '', microwave: false, pulloutSize: '', pulloutSlide: '', basket: false, basketSize: '', confirmed: false, note: '',
  };
}

export function exampleModules() {
  const cabinet = (id, name, kind, width, data) =>
    ({ ...newModule(id), name, kind, width, doors: 0, drawers: 0, shelves: 0, handles: 0, ...data });
  return [
    cabinet('C-1', 'Drawer stack', 'drawer', 500, { drawers: 3, handles: 3, slide: 20, basket: true, basketSize: '17 × 20', x: .24, y: .77, confirmed: true, note: 'Sample assumption. Three drawers and 20″ channels, based on the sketch and reference list.' }),
    cabinet('C-2', 'Base storage', 'base', 360, { doors: 1, handles: 1, hinge: 'standard', x: .24, y: .61 }),
    cabinet('C-3', 'Corner storage', 'corner', '', { doors: 1, handles: 1, x: .24, y: .45, note: 'Confirm the hinge and opening arrangement.' }),
    cabinet('C-4', 'Counter run', 'base', 475, { doors: 1, shelves: 1, handles: 1, hinge: 'standard', x: .37, y: .36 }),
    cabinet('C-5', 'Gas cylinder bay', 'base', 420, { doors: 1, handles: 1, hinge: 'standard', x: .54, y: .36 }),
    cabinet('C-6', 'Sink cabinet', 'sink', 705, { doors: 2, handles: 2, hinge: 'standard', x: .76, y: .36, confirmed: true, note: 'Sample assumption. Two hinged fronts. Confirm fittings against site measurements.' }),
    cabinet('C-7', 'Wall cabinet', 'wall', 600, { doors: 2, shelves: 1, handles: 2, hinge: 'standard', x: .69, y: .69 }),
    cabinet('C-8', 'Glazed wall cabinet', 'wall', 600, { doors: 2, shelves: 1, handles: 2, x: .84, y: .69, note: 'Specify hinges compatible with the glass fronts.' }),
  ];
}

export function missingDetails(module) {
  const missing = [];
  if (!module.id.trim() || module.kind === 'unknown') missing.push('ID and cabinet type');
  for (const field of ['doors', 'drawers', 'shelves', 'handles']) {
    if (module[field] === '') missing.push(field);
  }
  if (module.doors > 0 && !module.hinge) missing.push('hinge type');
  if (module.drawers > 0 && !module.slide) missing.push('channel length');
  if (module.basket && !basketDimensions(module.basketSize)) missing.push('basket width × depth');
  if ((module.pulloutSize || module.pulloutSlide) && !basketDimensions(module.pulloutSize)) missing.push('pullout width × depth');
  return missing;
}

export function assemble(modules, rules, extras) {
  const items = new Map();
  const add = (item, unit, quantity, source, confirmed) => {
    if (!quantity) return;
    const key = JSON.stringify([item.toLowerCase().trim(), unit]);
    const row = items.get(key) ?? { item, unit, quantity: 0, draftQuantity: 0, sources: new Set() };
    row.quantity += quantity;
    if (!confirmed) row.draftQuantity += quantity;
    row.sources.add(source);
    items.set(key, row);
  };

  for (const module of modules) {
    const counts = {
      standard: module.hinge === 'standard' ? module.doors : 0,
      right: module.hinge === 'right' ? module.doors : 0,
      wide: module.hinge === 'wide' ? module.doors : 0,
      offset: module.hinge === 'offset' ? module.doors : 0,
      handles: module.handles,
      shelves: module.shelves,
      slides: module.slide && module.drawerSystem === 'slides' ? module.drawers : 0,
      tandem: module.slide && module.drawerSystem === 'tandem' ? module.drawers : 0,
      metabox: module.slide && module.drawerSystem === 'metabox' ? module.drawers : 0,
      microwave: Number(module.microwave),
      modules: Number(module.kind !== 'unknown' && module.kind !== 'appliance'),
    };
    if (module.basket) {
      const size = basketDimensions(module.basketSize);
      if (size) {
        for (const style of ['4″ plain', '6″ plain', '8″ Thali']) {
          add(size + ' basket, ' + style, 'pc', 1, module.id, module.confirmed);
        }
        add('PVC cutlery tray', 'pc', 1, module.id, module.confirmed);
      }
    }
    const pullout = basketDimensions(module.pulloutSize);
    if (pullout) {
      add(pullout + ' 3-shelf bottle pullout', 'set', 1, module.id, module.confirmed);
      if (module.pulloutSlide) {
        add(module.pulloutSlide + '″ pullout channel', 'pair', 1, module.id, module.confirmed);
      }
    }
    for (const rule of rules) {
      add(rule.item.replaceAll('{length}', module.slide), rule.unit, counts[rule.source] * rule.rate,
          module.id, module.confirmed);
    }
  }
  for (const extra of extras) add(extra.item, extra.unit, extra.quantity, 'Manual', true);
  return [...items.values()].map(row => ({ ...row, sources: [...row.sources] }));
}

export function scanSuggestions(lines, crop, knownModules) {
  const suggestions = new Map();
  const existing = new Set(knownModules.map(module => module.id.toUpperCase()));
  for (const line of lines) {
    if (line.confidence < 15) continue;
    const labelPattern = /\bC\s*[-–.]?\s*(\d{1,3})\b/gi;
    const ids = [...line.text.matchAll(labelPattern)];
    const [left, top, right, bottom] = line.box;
    const x = crop.x + ((left + right) / 2 / crop.width) * crop.w;
    const y = crop.y + ((top + bottom) / 2 / crop.height) * crop.h;
    for (const match of ids) {
      const id = 'C-' + match[1];
      if (existing.has(id) || (suggestions.get(id)?.confidence ?? -1) >= line.confidence) continue;
      const module = { ...newModule(id), x, y, note: 'OCR: ' + line.text, confidence: line.confidence };
      if (ids.length === 1) inferExplicitNotes(module, line.text.replace(labelPattern, ' '));
      suggestions.set(id, module);
    }
  }
  return [...suggestions.values()];
}

function inferExplicitNotes(module, text) {
  if (/\bsink\b/i.test(text)) module.kind = 'sink';
  else if (/\bcorner\b/i.test(text)) module.kind = 'corner';
  else if (/\bwall\b/i.test(text)) module.kind = 'wall';
  else if (/\bbase\b/i.test(text)) module.kind = 'base';
  else if (/\bdrawers?\b/i.test(text)) module.kind = 'drawer';

  const channel = /\b(\d{1,2})\s*(?:["″]|in(?:ches)?\b)\s*(?:drawer\s+)?channels?\b/i.exec(text);
  if (channel) module.slide = Number(channel[1]);
  const tandem = /\b(\d{1,2})\s*(?:["″]|in(?:ches)?\b)\s*tandem\b/i.exec(text);
  if (tandem) {
    module.slide = Number(tandem[1]);
    module.drawerSystem = 'tandem';
  }
  const baskets = /\b(\d{1,2}(?:\.\d+)?\s*[x×]\s*\d{1,2}(?:\.\d+)?)\s+(?:3d\s+basket|basket\s+(?:kit|set))\b/i.exec(text);
  if (baskets) {
    module.basket = true;
    module.basketSize = basketDimensions(baskets[1]);
  }

  for (const [field, pattern] of [
    ['doors', /\b(\d+)\s+doors?\b/i],
    ['drawers', /\b(\d+)\s+drawers?\b/i],
    ['shelves', /\b(\d+)\s+(?:shelves|shelf)\b/i],
    ['handles', /\b(\d+)\s+handles?\b/i],
    ['width', /\b(?:width|w)\s*[:=]?\s*(\d+)\s*mm\b/i],
  ]) {
    const count = pattern.exec(text);
    if (count) module[field] = Number(count[1]);
  }
}

function csvField(value) {
  let string = String(value);
  if (/^\s*[=+\-@]/.test(string) || /^[\t\r\n]/.test(string)) string = "'" + string;
  return '"' + string.replaceAll('"', '""') + '"';
}

export function exportRows(items, project, ready) {
  return [
    ['Project', 'List status', 'Hardware item', 'Quantity', 'Unit', 'Unconfirmed quantity', 'Source'],
    ...items.map(item => [
      project, ready ? 'Reviewed' : 'Draft', item.item, item.quantity, item.unit,
      item.draftQuantity, item.sources.join(', '),
    ]),
  ].map(row => row.map(csvField).join(',')).join('\r\n');
}

export function basketDimensions(value) {
  const match = /^\s*([1-9]\d?(?:\.\d+)?)\s*[x×]\s*([1-9]\d?(?:\.\d+)?)\s*$/i.exec(value);
  return match ? match.slice(1).map(Number).join(' × ') : '';
}

export const secondReference = [
  ['21 × 18 basket, 4″ plain', 1, 'pc', 'Confirm basket width from handwriting'],
  ['21 × 18 basket, 6″ plain', 1, 'pc', 'Confirm basket width from handwriting'],
  ['21 × 18 basket, 8″ Thali', 1, 'pc', 'Confirm basket width from handwriting'],
  ['PVC cutlery tray', 1, 'pc'], ['18″ drawer channel', 3, 'pair'],
  ['6″ handle', 6, 'pc'], ['Shelf support', 16, 'Review', 'Sheet says “SELF BOTTOM”. Confirm part and unit.'],
  ['180° hinge', 1, 'Review', 'Unit unspecified'], ['90° hinge', 1, 'Review', 'Unit unspecified'],
  ['0° hinge', 10, 'Review', 'Unit unspecified'], ['8 hinge', 2, 'Review', 'Confirm hinge model and unit'],
  ['5/8″ screw', 240, 'pc'], ['30 mm screw', 42, 'pc'], ['36 mm screw', 36, 'pc'],
  ['50 mm screw', 18, 'pc'], ['1 × 1 L bracket', 22, 'pc'],
  ['Aralite', 1, 'Review', 'Confirm product and unit'], ['Hetex', 1, 'Review', 'Confirm product and unit'],
  ['25 mm screw', 48, 'pc'],
];

export function secondModules() {
  const cabinet = (id, name, kind, width, x, y, details = {}) =>
    ({ ...newModule(id), name, kind, width, x, y, ...details });
  return [
    cabinet('C-1', 'Gas cylinder bay', 'base', '', .23, .38),
    cabinet('C-2', 'Drawer stack', 'drawer', 600, .39, .38, {
      doors: 0, drawers: 3, shelves: 0, handles: 3, slide: 18, basket: true,
      basketSize: '21 × 18', note: 'Three pairs of 18″ channels are listed. Check the handwritten basket width and handle count.',
    }),
    cabinet('C-3', 'Base storage', 'base', 710, .57, .38),
    cabinet('C-4', 'Base storage', 'base', 610, .76, .38),
    cabinet('C-5', 'Corner return', 'corner', '', .24, .52),
    cabinet('C-6', 'Sink cabinet', 'sink', '', .24, .74),
    cabinet('C-8', 'Right wall cabinet', 'wall', 1080, .74, .16, {
      note: 'Review the ID and door configuration against the sketch.',
    }),
    cabinet('C-10', 'Left wall cabinet', 'wall', 900, .32, .16, {
      note: 'Review the ID and door configuration against the sketch.',
    }),
  ];
}

const thirdReference = [
  ...sampleReference.slice(0, 5),
  ['6″ handle', 4, 'pc'], ['Microwave shelf bracket', 1, 'set', 'Check handwritten annotation'],
  ['Shelf support', 8, 'pc', 'Verify “SELF BOTTOM” against your stock catalog'],
  ['180° hinge', 1, 'Review'], ['90° hinge', 1, 'Review'], ['0° hinge', 8, 'pair'],
  ['5/8″ screw', 170, 'pc'], ['30 mm screw', 36, 'pc'], ['36 mm screw', 30, 'pc'],
  ['50 mm screw', 12, 'pc'], ['1 × 1 L bracket', 24, 'pc'], ['Aralite', 1, 'Review'],
  ['Hetex', 1, 'Review'], ['25 mm screw', 48, 'pc'],
];

const fourthReference = [
  ['6 × 18 3-shelf bottle pullout', 1, 'set'], ['18″ pullout channel', 1, 'pair'],
  ['20″ tandem basket', 3, 'pair'], ['6″ handle', 10, 'pc'],
  ['Shelf support', 12, 'Review', 'Verify “SELF BOTTOM” against your stock catalog'],
  ['180° hinge', 1, 'Review'], ['90° hinge', 1, 'Review'], ['0° hinge', 12, 'Review'],
  ['5/8″ screw', 230, 'pc'], ['30 mm screw', 42, 'pc'], ['36 mm screw', 42, 'pc'],
  ['50 mm screw', 30, 'pc'], ['1 × 1 L bracket', 16, 'pc'], ['Aralite', 1, 'pc'],
  ['Hetex', 1, 'pc'], ['25 mm screw', 48, 'pc'],
];

const fifthReference = [
  ...secondReference.slice(0, 5).map(row => row.slice(0, 3)),
  ['6″ handle', 3, 'Review'], ['Shelf support', 8, 'Review', 'Verify “SELF BOTTOM” against your stock catalog'],
  ['180° hinge', 1, 'Review'], ['90° hinge', 1, 'Review'], ['0° hinge', 7, 'Review'],
  ['5/8″ screw', 150, 'pc'], ['30 mm screw', 30, 'pc'], ['36 mm screw', 30, 'pc'],
  ['50 mm screw', 12, 'pc'], ['1 × 1 L bracket', 22, 'pc'], ['Aralite', 1, 'Review'],
  ['Hetex', 1, 'Review'], ['25 mm screw', 36, 'pc'],
];

function buildModules(rows) {
  return rows.map(([id, name, kind, width, x, y, details]) =>
    ({ ...newModule(id), name, kind, width, x, y, ...details }));
}

function thirdModules() {
  return buildModules([
    ['C-1', 'Corner storage', 'corner', '', .24, .57],
    ['C-2', 'Sink cabinet', 'sink', '', .24, .75],
    ['C-3', 'Gas cylinder bay', 'base', '', .37, .39],
    ['C-4', 'Base storage', 'base', 360, .51, .39],
    ['C-5', 'Drawer stack', 'drawer', 500, .65, .39, { doors: 0, drawers: 3, shelves: 0, slide: 20, basket: true, basketSize: '17 × 20' }],
    ['C-6', 'Base storage', 'base', '', .79, .39],
    ['C-8', 'Right wall cabinet', 'wall', '', .72, .16],
    ['C-10', 'Left wall cabinet', 'wall', '', .32, .16],
  ]);
}

function fourthModules() {
  return buildModules([
    ['C-1', 'Sink cabinet', 'sink', '', .76, .74],
    ['C-2', 'Corner return', 'corner', '', .76, .52],
    ['C-3', 'Bottle pullout', 'base', '', .76, .86, { pulloutSize: '6 × 18', pulloutSlide: 18, note: 'Confirm which bay contains the pullout and whether its channel is supplied separately.' }],
    ['C-4', 'Corner storage', 'corner', '', .62, .39],
    ['C-5', 'Tandem drawer stack', 'drawer', 750, .36, .39, { doors: 0, drawers: 3, shelves: 0, slide: 20, drawerSystem: 'tandem' }],
    ['C-6', 'Right wall cabinet', 'wall', '', .73, .16],
    ['C-7', 'Center wall cabinet', 'wall', 800, .51, .16],
    ['C-8', 'Left wall cabinet', 'wall', '', .29, .16],
    ['C-9', 'Separate wall cabinet', 'wall', 800, .36, .73],
  ]);
}

function fifthModules() {
  return buildModules([
    ['C-1', 'Corner storage', 'corner', '', .61, .39],
    ['C-2', 'Base storage', 'base', 585, .44, .39],
    ['C-3', 'Drawer stack', 'drawer', 630, .27, .39, { doors: 0, drawers: 3, shelves: 0, slide: 18, basket: true, basketSize: '21 × 18' }],
    ['C-4', 'Corner return', 'corner', '', .76, .50],
    ['C-5', 'Sink cabinet', 'sink', 580, .76, .73],
    ['C-6', 'Separate wall cabinet', 'wall', 600, .51, .73],
    ['C-7', 'Wall cabinet', 'wall', 780, .35, .16],
  ]);
}

export const examples = {
  'sample-one': { name: 'L-shaped kitchen', modules: exampleModules, reference: sampleReference },
  'sample-two': { name: 'Kitchen 2 · 21 × 18 basket', modules: secondModules, reference: secondReference },
  'sample-three': { name: 'Kitchen 3 · 17 × 20 basket', modules: thirdModules, reference: thirdReference },
  'sample-four': { name: 'Kitchen 4 · Tandem and pullout', modules: fourthModules, reference: fourthReference },
  'sample-five': { name: 'Kitchen 5 · 18″ channels', modules: fifthModules, reference: fifthReference },
};
