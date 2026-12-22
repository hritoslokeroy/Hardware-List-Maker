export const kinds = {
  base: 'Base cabinet',
  corner: 'Base corner cabinet',
  drawer: 'Drawer stack',
  sink: 'Sink cabinet',
  wall: 'Wall cabinet',
  'wall-corner': 'Upper corner cabinet',
  appliance: 'Appliance space',
  unknown: 'Needs classification',
};

export const baseKinds = new Set(['base', 'corner', 'drawer', 'sink']);
export const upperKinds = new Set(['wall', 'wall-corner']);
export const cornerKinds = new Set(['corner', 'wall-corner']);

export function isFittedCabinet(kind) {
  return baseKinds.has(kind) || upperKinds.has(kind);
}

export const cabinetNumberFields = [
  'width', 'depth', 'height', 'doors', 'drawers', 'shelves', 'handles', 'slide', 'pulloutSlide',
  'frameVerticals', 'fullVerticals', 'hardwareUnits', 'shortScrewBrackets', 'topPutty', 'bottomPutty', 'basketFronts',
];

const basketStyles = ['4″ plain', '6″ plain', '8″ Thali'];
export const basketKitPattern = /\b(?:3\s*D\s+baskets?|basket\s+(?:kit|set))\b/i;
export const bottlePulloutPattern = /\bbottle\s+pull[ -]?out\b|\bB\.?\s*T\.?\s*[-:=]\s*1\b|\bB\.T\.(?=\s|$)/i;
const channelSources = ['slides', 'tandem', 'metabox'];
const shelfBottomItem = 'Shelf bottom 5/8″ screw';
const kitchenConsumables = ['Ararite', 'Hetex'];
const itemAliases = new Map([
  ['8 hinge', '8° hinge'],
  ['aralite', 'ararite'], ['aralight', 'ararite'],
  ['shelf bottom', shelfBottomItem.toLowerCase()], ['self bottom', shelfBottomItem.toLowerCase()],
]);

export function hardwareNameKey(item) {
  const key = item.toLowerCase().trim();
  return itemAliases.get(key) ?? key;
}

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

export function newModule(id = '') {
  return {
    id, name: '', kind: 'unknown', width: '', depth: '', height: '', doors: '', drawers: '', shelves: '',
    handles: '', slide: '', drawerSystem: 'slides', hinge: '', microwave: false,
    pullout: false, pulloutSize: '', pulloutSlide: '', basket: false, basketSize: '', confirmed: false, note: '',
    frameVerticals: '', hardwareUnits: '', frameFixing: '', leftJoin: '', rightJoin: '', topPutty: '', bottomPutty: '', basketFronts: '',
    fullVerticals: '', shortScrewBrackets: '',
  };
}

function fittingCounts(module, workshop) {
  const doors = module.doors || 0;
  const corner = workshop && cornerKinds.has(module.kind);
  const cornerWide = Number(corner && doors >= 1);
  const cornerRight = Number(corner && doors >= 2);
  const otherDoors = doors - cornerWide - cornerRight;
  const hinge = module.hinge || (workshop ? 'standard' : '');

  const kitBaskets = module.basket ? basketStyles.length : 0;
  const basketFronts = workshop ? (Number.isInteger(module.basketFronts) ? module.basketFronts : kitBaskets) : 0;
  const basketChannels = workshop ? Math.max(kitBaskets, basketFronts) : 0;
  const drawers = module.drawers || 0;
  // The drawer count can already include the selected basket kit.
  const channelDrawers = Math.max(drawers, basketChannels);
  const pullout = Boolean(module.pullout || basketDimensions(module.pulloutSize) || module.pulloutSlide);
  return {
    standard: hinge === 'standard' ? otherDoors : 0,
    right: cornerRight + (hinge === 'right' ? otherDoors : 0),
    wide: cornerWide + (hinge === 'wide' ? otherDoors : 0),
    offset: hinge === 'offset' ? otherDoors : 0,
    handles: workshop ? (upperKinds.has(module.kind) ? doors : 0) : module.handles,
    shelves: module.shelves,
    slides: module.drawerSystem === 'slides' ? channelDrawers : (module.drawerSystem === 'tandem' ? basketChannels : 0),
    tandem: module.drawerSystem === 'tandem' ? drawers : 0,
    metabox: module.drawerSystem === 'metabox' ? channelDrawers : 0,
    microwave: Number(module.microwave),
    modules: Number(isFittedCabinet(module.kind)),
    basketFronts, kitBaskets, pullout,
  };
}

function baseHardwareUnits(module, fittings) {
  if (Number.isInteger(module.hardwareUnits)) return module.hardwareUnits;
  const otherBaskets = Math.max(0, fittings.basketFronts - fittings.kitBaskets);
  return Number(Boolean(module.basket)) + Number(fittings.pullout) + fittings.tandem + otherBaskets;
}

function frameFixing(module, hardwareUnits) {
  if (module.frameFixing) return module.frameFixing;
  if (hardwareUnits > 0) return 'hardware';
  return module.doors > 0 ? 'door' : 'none';
}

function puttyScrews(module) {
  const top = module.topPutty || module.width || 0;
  const bottom = module.bottomPutty || module.width || 0;
  return Math.ceil(top / 300) + Math.ceil(bottom / 300);
}

function assemblyParts(module, fittings, screwsByFront) {
  const hingePairs = fittings.standard + fittings.right + fittings.wide + fittings.offset;
  const channelPairs = fittings.slides + fittings.metabox + Number(fittings.pullout);
  const basketFronts = fittings.basketFronts + Number(fittings.pullout);
  // Hinges and separate channels are ordered in pairs. Tandem boxes use their panel and fascia allowance.
  const fittingScrews = 12 * hingePairs + 8 * channelPairs + 18 * fittings.tandem + 8 * basketFronts;

  if (upperKinds.has(module.kind)) {
    const screws = puttyScrews(module);
    return [['50 mm screw', screws], ['30 mm screw', screws], ['25 mm screw', 8], ['5/8″ screw', fittingScrews]];
  }

  const hardwareUnits = baseHardwareUnits(module, fittings);
  const fullVerticals = Number.isInteger(module.fullVerticals) ? module.fullVerticals : module.basket ? 2 : 0;
  const frameVerticals = Number.isInteger(module.frameVerticals) ? module.frameVerticals : Math.max(0, 2 - fullVerticals);
  const brackets = frameVerticals + 2 * fullVerticals + 4 * (module.shelves || 0);
  // The 5/8″ allowance still uses the earlier bracket basis or the reviewed count entered for this cabinet.
  const shortBrackets = Number.isInteger(module.shortScrewBrackets) ? module.shortScrewBrackets : (module.frameVerticals || 0) + 2 * hardwareUnits;
  const joins = Number(module.leftJoin === 'frame') + Number(module.rightJoin === 'frame');
  const fixing = frameFixing(module, hardwareUnits);
  let frameScrews = { hardware: 8, door: 4, none: 0 }[fixing];
  if (screwsByFront && !module.frameFixing) {
    const drawers = module.drawers || 0;
    const drawerFronts = module.drawerSystem === 'tandem' ? drawers + fittings.basketFronts : Math.max(drawers, fittings.basketFronts);
    frameScrews = 5 * (module.doors || 0) + 10 * drawerFronts + 8 * Number(fittings.pullout);
  }
  return [
    ['1 × 1 L bracket', brackets], ['36 mm screw', frameScrews],
    ['30 mm screw', 3 * joins], ['25 mm screw', 2 * brackets], ['5/8″ screw', fittingScrews + 2 * shortBrackets],
  ];
}

export function missingDetails(module, semiModular = false) {
  const missing = [];
  const workshop = semiModular && isFittedCabinet(module.kind);
  const fittings = fittingCounts(module, workshop);
  const knownBasketDrawers = workshop && module.drawerSystem !== 'tandem' && (fittings.kitBaskets || fittings.basketFronts);
  if (!module.id.trim() || module.kind === 'unknown') missing.push('cabinet type');
  for (const field of ['doors', 'shelves']) {
    if (module[field] === '') missing.push(field);
  }
  if (module.drawers === '' && !knownBasketDrawers) missing.push('drawers');
  if (!workshop && module.handles === '') missing.push('handles');
  if (!workshop && module.doors > 0 && !module.hinge) missing.push('hinge type');
  if (!module.slide && (fittings.slides || fittings.metabox || fittings.tandem || module.drawers > 0)) missing.push('channel length');
  if (module.basket && !basketDimensions(module.basketSize)) missing.push('basket width × depth');
  if (fittings.pullout && !basketDimensions(module.pulloutSize)) {
    missing.push('pullout width × depth');
  }
  if (fittings.pullout && !module.pulloutSlide) missing.push('pullout channel length');
  if (workshop && upperKinds.has(module.kind) && (!module.topPutty || !module.bottomPutty) && !module.width) {
    missing.push('cabinet width or both putty lengths');
  }
  if (workshop && baseKinds.has(module.kind)) {
    const hardwareUnits = baseHardwareUnits(module, fittings);
    if (module.frameFixing === 'hardware' && hardwareUnits === 0 && !Number.isInteger(module.hardwareUnits)) {
      missing.push('hardware units');
    }
    if (hardwareUnits > 0 || frameFixing(module, hardwareUnits) === 'hardware') {
      if (!module.leftJoin) missing.push('left side join');
      if (!module.rightJoin) missing.push('right side join');
    }
  }
  return missing;
}

export function assemble(modules, rules, extras, semiModular = false, { includeKitchenConsumables = true, screwsByFront = false } = {}) {
  const items = new Map();
  const add = (item, unit, quantity, source, confirmed, size) => {
    if (!quantity) return;
    const name = semiModular ? hardwareNameKey(item) : item.toLowerCase().trim();
    const needsSize = size === '';
    const key = JSON.stringify([name, unit, needsSize]);
    const row = items.get(key) ?? {
      item, unit, quantity: 0, draftQuantity: 0, sources: new Set(),
      ...(size ? { size } : {}), ...(needsSize ? { needsSize } : {}),
    };
    row.quantity += quantity;
    if (!confirmed || needsSize) row.draftQuantity += quantity;
    row.sources.add(source);
    items.set(key, row);
  };

  for (const module of modules) {
    const workshop = semiModular && isFittedCabinet(module.kind);
    const counts = fittingCounts(module, workshop);
    if (module.basket) {
      const size = basketDimensions(module.basketSize);
      for (const style of basketStyles) {
        add((size ? size + ' basket, ' : 'Basket, ') + style, 'pc', 1, module.id, module.confirmed, size ? size + ' in' : '');
      }
      add('PVC cutlery tray', 'pc', 1, module.id, module.confirmed);
    }
    if (counts.pullout) {
      const size = basketDimensions(module.pulloutSize);
      const length = module.pulloutSlide ? module.pulloutSlide + '″' : '';
      add(size ? size + ' 3-shelf bottle pullout' : 'Bottle pullout', 'set', 1, module.id, module.confirmed, size ? size + ' in' : '');
      add(length ? length + ' pullout channel' : 'Pullout channel', 'pair', 1, module.id, module.confirmed, length);
    }
    for (const rule of rules) {
      let item = rule.item;
      if (workshop && rule.source === 'shelves' && item === 'Shelf support') item = shelfBottomItem;
      if (workshop && rule.source === 'offset' && item === '8 hinge') item = '8° hinge';
      const channel = channelSources.includes(rule.source);
      const size = channel ? (module.slide ? module.slide + '″' : '') : undefined;
      if (channel && !size) {
        item = item.replace(/\{length\}\s*(?:″|”|"|in(?:ches)?\b)?\s*/gi, '').trim() || sources[rule.source];
        item = item[0].toUpperCase() + item.slice(1);
      } else item = item.replaceAll('{length}', module.slide);
      add(item, rule.unit, counts[rule.source] * rule.rate, module.id, module.confirmed, size);
    }
    if (workshop) {
      for (const [item, quantity] of assemblyParts(module, counts, screwsByFront)) {
        add(item, 'pc', quantity, module.id, module.confirmed);
      }
    }
  }
  for (const extra of extras) {
    const source = extra.cabinetId ? extra.cabinetId + ' (manual)' : 'Manual';
    add(extra.item, extra.unit, extra.quantity, source, true);
  }
  if (semiModular && includeKitchenConsumables && modules.some(module => isFittedCabinet(module.kind))) {
    const existing = new Set([...items.values()].map(row => hardwareNameKey(row.item)));
    const confirmed = modules.every(module => module.confirmed);
    for (const item of kitchenConsumables) {
      if (!existing.has(hardwareNameKey(item))) add(item, 'pc', 1, 'Kitchen', confirmed);
    }
  }
  return [...items.values()].map(row => ({ ...row, sources: [...row.sources] }));
}

export function hardwareQuantityKey(row) {
  return JSON.stringify([row.item, row.unit, Boolean(row.needsSize)]);
}

export function applyReviewedQuantities(items, reviewedQuantities) {
  const totals = new Map(reviewedQuantities.map(row => [hardwareQuantityKey(row), row.quantity]));
  return items.map(item => {
    const quantity = totals.get(hardwareQuantityKey(item));
    if (quantity === undefined) return item;
    return { ...item, quantity, calculatedQuantity: item.quantity, draftQuantity: item.needsSize ? quantity : 0 };
  });
}

function csvField(value) {
  let string = String(value);
  if (/^\s*[=+\-@]/.test(string) || /^[\t\r\n]/.test(string)) string = "'" + string;
  return '"' + string.replaceAll('"', '""') + '"';
}

export function exportRows(items, project, ready) {
  return [
    ['Project', 'List status', 'Hardware item', 'Quantity', 'Unit', 'Unconfirmed quantity', 'Source', 'Size', 'Review'],
    ...items.map(item => [
      project, ready ? 'Reviewed' : 'Draft', item.item, item.quantity, item.unit,
      item.draftQuantity, item.sources.join(', '),
      item.size ?? '', item.needsSize ? 'Size to confirm' : item.calculatedQuantity !== undefined ? 'Reviewed quantity'
        : item.draftQuantity ? 'Quantity to check' : 'Checked',
    ]),
  ].map(row => row.map(csvField).join(',')).join('\r\n');
}

export function basketDimensions(value) {
  const match = /^\s*([1-9]\d?(?:\.\d+)?)\s*[x×]\s*([1-9]\d?(?:\.\d+)?)\s*$/i.exec(value);
  return match ? match.slice(1).map(Number).join(' × ') : '';
}
