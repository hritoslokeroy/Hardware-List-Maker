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

export function newModule(id = '') {
  return {
    id, name: '', kind: 'unknown', width: '', depth: '', height: '', doors: '', drawers: '', shelves: '',
    handles: '', slide: '', drawerSystem: 'slides', hinge: '', microwave: false, pulloutSize: '', pulloutSlide: '', basket: false, basketSize: '', confirmed: false, note: '',
  };
}

export function missingDetails(module) {
  const missing = [];
  if (!module.id.trim() || module.kind === 'unknown') missing.push('cabinet type');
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
  for (const extra of extras) {
    const source = extra.cabinetId ? extra.cabinetId + ' (manual)' : 'Manual';
    add(extra.item, extra.unit, extra.quantity, source, true);
  }
  return [...items.values()].map(row => ({ ...row, sources: [...row.sources] }));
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
