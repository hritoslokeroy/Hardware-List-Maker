import assert from 'node:assert/strict';
import test from 'node:test';
import { applyReviewedQuantities, assemble, exportRows, hardwareNameKey, initialRules, missingDetails, newModule } from '../web/hardware.js';
import { emptyProject, normalizeProject } from '../web/projects.js';

function parts(details) {
  const cabinet = { ...newModule('C-1'), ...details };
  return Object.fromEntries(assemble([cabinet], [], [], true, { includeKitchenConsumables: false }).map(row => [row.item, row.quantity]));
}

test('each upper putty strip rounds up to the next 300 mm increment', () => {
  for (const [width, screws] of [[1, 2], [300, 2], [301, 4], [600, 4], [601, 6], [750, 6], [900, 6], [901, 8]]) {
    assert.deepEqual(parts({ kind: 'wall', width }), {
      '50 mm screw': screws, '30 mm screw': screws, '25 mm screw': 8,
    });
  }
  assert.deepEqual(parts({ kind: 'wall', width: 1200, topPutty: 300, bottomPutty: 601 }), {
    '50 mm screw': 4, '30 mm screw': 4, '25 mm screw': 8,
  });
  assert.deepEqual(parts({ kind: 'wall', topPutty: 299 }), {
    '50 mm screw': 1, '30 mm screw': 1, '25 mm screw': 8,
  });
});

test('base brackets count cabinet sides, with three screws per joined side', () => {
  const frame = { kind: 'base', frameVerticals: 2, leftJoin: 'frame', rightJoin: 'granite' };
  assert.deepEqual(parts({ ...frame, pulloutSize: '6 × 18' }), {
    '1 × 1 L bracket': 2, '36 mm screw': 8, '30 mm screw': 3, '25 mm screw': 4,
    '6 × 18 3-shelf bottle pullout': 1, 'Pullout channel': 1, '5/8″ screw': 24,
  });
  assert.deepEqual(parts({ ...frame, basket: true }), {
    '1 × 1 L bracket': 6, '36 mm screw': 8, '30 mm screw': 3, '25 mm screw': 12, '5/8″ screw': 56,
    'Basket, 4″ plain': 1, 'Basket, 6″ plain': 1, 'Basket, 8″ Thali': 1, 'PVC cutlery tray': 1,
  });
  const tandem = { ...frame, drawerSystem: 'tandem', drawers: 3 };
  assert.deepEqual(parts({ ...tandem, rightJoin: 'frame' }), {
    '1 × 1 L bracket': 2, '36 mm screw': 8, '30 mm screw': 6, '25 mm screw': 4, '5/8″ screw': 70,
  });
  assert.deepEqual(parts({ ...tandem, hardwareUnits: 1, leftJoin: 'granite' }), {
    '1 × 1 L bracket': 2, '36 mm screw': 8, '25 mm screw': 4, '5/8″ screw': 62,
  });
  assert.deepEqual(parts({ ...tandem, hardwareUnits: 0, frameFixing: 'hardware', leftJoin: 'none' }), {
    '1 × 1 L bracket': 2, '36 mm screw': 8, '25 mm screw': 4, '5/8″ screw': 58,
  });
});

test('a framed cabinet gets two brackets and a full cabinet gets four', () => {
  assert.deepEqual(parts({ kind: 'base' }), { '1 × 1 L bracket': 2, '25 mm screw': 4 });
  assert.equal(parts({ kind: 'base', fullVerticals: 1 })['1 × 1 L bracket'], 3);
  assert.equal(parts({ kind: 'drawer', basket: true })['1 × 1 L bracket'], 4);
  assert.equal(parts({ kind: 'base', fullVerticals: 2 })['1 × 1 L bracket'], 4);
  assert.equal(parts({ kind: 'corner', frameVerticals: 0 })['1 × 1 L bracket'], undefined);
});

test('each lower shelf adds four brackets with a separate 5/8″ allowance', () => {
  const cabinet = { kind: 'drawer', basket: true, fullVerticals: 2, frameVerticals: 1, shelves: 1 };
  assert.deepEqual(parts({ ...cabinet, shortScrewBrackets: 2 }), {
    '1 × 1 L bracket': 9, '36 mm screw': 8, '25 mm screw': 18, '5/8″ screw': 52,
    'Basket, 4″ plain': 1, 'Basket, 6″ plain': 1, 'Basket, 8″ Thali': 1, 'PVC cutlery tray': 1,
  });
  assert.equal(parts({ ...cabinet, shortScrewBrackets: 0 })['5/8″ screw'], 48);
  assert.equal(parts({ ...cabinet, fullVerticals: 0 })['1 × 1 L bracket'], 5);
  assert.equal(parts({ kind: 'wall', width: 600, shelves: 1 })['1 × 1 L bracket'], undefined);
});

test('top-frame screws count a frame-door cabinet once regardless of door count', () => {
  assert.deepEqual(parts({ kind: 'corner', frameVerticals: 3, doors: 2, leftJoin: 'frame', rightJoin: 'none' }), {
    '1 × 1 L bracket': 3, '36 mm screw': 4, '30 mm screw': 3, '25 mm screw': 6, '5/8″ screw': 30,
  });
  assert.deepEqual(parts({ kind: 'base', doors: 2, frameFixing: 'none' }), {
    '1 × 1 L bracket': 2, '25 mm screw': 4, '5/8″ screw': 24,
  });
  assert.deepEqual(parts({ kind: 'appliance', width: 600 }), {});
});

test('factory front rates count lower doors, tandem drawers and basket fascias once', () => {
  const modules = [
    { ...newModule('C-1'), kind: 'base', doors: 7 },
    { ...newModule('C-2'), kind: 'drawer', drawerSystem: 'tandem', drawers: 2 },
    { ...newModule('C-3'), kind: 'drawer', basket: true, drawers: 3 },
    { ...newModule('C-4'), kind: 'wall', width: 900, doors: 3 },
  ];
  const factory = assemble(modules, initialRules, [], true, { screwsByFront: true });
  assert.deepEqual(factory.filter(row => row.item === '36 mm screw').map(row => [row.quantity, row.sources]),
    [[85, ['C-1', 'C-2', 'C-3']]]);
  assert.deepEqual(factory.filter(row => row.item === 'Drawer channel').map(row => [row.quantity, row.sources]),
    [[3, ['C-3']]]);
  assert.equal(factory.find(row => row.item === 'Tandem basket').quantity, 2);
  modules[0].frameFixing = 'none';
  assert.equal(assemble(modules, [], [], true, { screwsByFront: true }).find(row => row.item === '36 mm screw').quantity, 50);
  assert.equal(assemble(modules, [], [], true).find(row => row.item === '36 mm screw').quantity, 16);
  const fewerFascias = [{ ...modules[2], drawers: 2, basketFronts: 2 }];
  const adjusted = assemble(fewerFascias, initialRules, [], true, { screwsByFront: true });
  assert.equal(adjusted.find(row => row.item === '36 mm screw').quantity, 20);
  assert.equal(adjusted.find(row => row.item === 'Drawer channel').quantity, 3);
});

test('factory-reviewed totals replace quantities in the same unit and retain pending sizes', () => {
  const project = emptyProject('Reviewed kitchen');
  project.reviewedQuantities = [
    { item: 'Drawer channel', quantity: 3, unit: 'pair', needsSize: true },
    { item: '5/8″ screw', quantity: 250, unit: 'pc', needsSize: false },
  ];
  const restored = normalizeProject(project);
  assert.equal(restored.screwsByFront, true);
  assert.equal(normalizeProject({ name: 'Legacy', modules: [] }).screwsByFront, false);
  const rows = [
    { item: 'Drawer channel', quantity: 5, unit: 'pair', needsSize: true, draftQuantity: 5, sources: ['C-2'] },
    { item: '5/8″ screw', quantity: 168, unit: 'pc', draftQuantity: 168, sources: ['C-2'] },
  ];
  const [channel, screw] = applyReviewedQuantities(rows, restored.reviewedQuantities);
  assert.deepEqual([channel.quantity, channel.calculatedQuantity, channel.draftQuantity, channel.needsSize], [3, 5, 3, true]);
  assert.deepEqual([screw.quantity, screw.calculatedQuantity, screw.draftQuantity], [250, 168, 0]);
  assert.match(exportRows([screw], 'Kitchen', false), /"250","pc","0","C-2","","Reviewed quantity"/);
  const sized = { ...rows[0], needsSize: false, size: '18″' };
  assert.equal(applyReviewedQuantities([sized], restored.reviewedQuantities)[0].quantity, 5);
});

test('upper and base quantities combine with cabinet sources and draft quantities', () => {
  const wall = { ...newModule('C-1'), kind: 'wall', width: 600, confirmed: true };
  const lower = { ...newModule('C-2'), kind: 'base', basket: true, frameVerticals: 2, leftJoin: 'frame', rightJoin: 'granite' };
  const rows = assemble([wall, lower], initialRules, [], true);
  assert.deepEqual(rows.find(row => row.item === '30 mm screw'), {
    item: '30 mm screw', unit: 'pc', quantity: 7, draftQuantity: 3, sources: ['C-1', 'C-2'],
  });
  assert.equal(rows.find(row => row.item === '25 mm screw').quantity, 20);
  assert.deepEqual(assemble([wall, lower], initialRules, []).map(row => row.item), [
    'Basket, 4″ plain', 'Basket, 6″ plain', 'Basket, 8″ Thali', 'PVC cutlery tray',
  ]);
});

test('existing backups keep their calculations until fasteners are enabled', () => {
  const cabinet = { ...newModule('C-1'), kind: 'wall', width: 600 };
  assert.equal(emptyProject('New kitchen').semiModular, true);
  const legacy = normalizeProject({ name: 'Previous kitchen', modules: [cabinet] });
  assert.equal(legacy.semiModular, false);
  assert.deepEqual(assemble(legacy.modules, legacy.rules, legacy.extras, legacy.semiModular), []);

  const current = normalizeProject({ name: 'Updated kitchen', semiModular: true, modules: [
    { ...cabinet, topPutty: 300 },
    { id: 'C-2', kind: 'base', basket: true, frameVerticals: 0, hardwareUnits: 0, basketVerticals: 2, shortScrewBrackets: 0,
      frameFixing: 'hardware', leftJoin: 'granite', rightJoin: 'frame' },
  ] });
  assert.equal(current.semiModular, true);
  assert.equal(current.modules[0].topPutty, 300);
  assert.equal(current.modules[1].frameVerticals, 0);
  assert.equal(current.modules[1].hardwareUnits, 0);
  assert.equal(current.modules[1].fullVerticals, 2);
  assert.equal(current.modules[1].shortScrewBrackets, 0);
  assert.equal(current.modules[1].leftJoin, 'granite');
  assert.equal(current.modules[1].rightJoin, 'frame');
  assert.equal(current.modules[1].frameFixing, 'hardware');
  const priorReview = normalizeProject({
    name: 'Previously checked kitchen', semiModular: true, checked: true,
    modules: [{ ...cabinet, confirmed: true }],
  });
  assert.equal(priorReview.checked, false);
  assert.equal(priorReview.modules[0].confirmed, false);
  const checkedBackup = normalizeProject({ ...priorReview, checked: true, modules: [{ ...priorReview.modules[0], confirmed: true }] });
  assert.equal(checkedBackup.checked, true);
  assert.equal(checkedBackup.modules[0].confirmed, true);
});

test('unknown assembly measurements and lower connections stay open for review', () => {
  const fittings = { ...newModule('C-1'), doors: 0, drawers: 0, shelves: 0, handles: 0 };
  assert.deepEqual(missingDetails({ ...fittings, kind: 'wall', topPutty: 300 }, true), ['cabinet width or both putty lengths']);
  assert.deepEqual(missingDetails({ ...fittings, kind: 'wall', topPutty: 300, bottomPutty: 450 }, true), []);
  const lower = { ...fittings, kind: 'base', pulloutSize: '6 × 18', pulloutSlide: 18, rightJoin: 'granite' };
  assert.deepEqual(missingDetails(lower, true), ['left side join']);
  assert.deepEqual(missingDetails({ ...lower, frameVerticals: 0, leftJoin: 'none' }, true), []);
  assert.deepEqual(missingDetails({ ...lower, frameVerticals: 0, leftJoin: 'none', pulloutSlide: '' }, true), ['pullout channel length']);
});

function hardwareFor(details) {
  const cabinet = { ...newModule('C-1'), ...details };
  return new Map(assemble([cabinet], initialRules, [], true, { includeKitchenConsumables: false })
    .map(row => [row.item, [row.quantity, row.unit]]));
}

test('each upper door gets one handle and each ordinary or shared door gets one hinge pair', () => {
  const upper = hardwareFor({ kind: 'wall', doors: 2, shelves: 3 });
  assert.deepEqual(upper.get('0° hinge'), [2, 'pair']);
  assert.deepEqual(upper.get('6″ handle'), [2, 'pc']);
  assert.deepEqual(upper.get('5/8″ screw'), [24, 'pc']);
  assert.deepEqual(upper.get('Shelf bottom 5/8″ screw'), [12, 'pc']);
  assert.equal(upper.has('Shelf support'), false);

  const lower = hardwareFor({ kind: 'base', doors: 1, hinge: 'offset', handles: 5 });
  assert.deepEqual(lower.get('8° hinge'), [1, 'pair']);
  assert.deepEqual(lower.get('5/8″ screw'), [12, 'pc']);
  assert.equal(lower.has('0° hinge'), false);
  assert.equal(lower.has('6″ handle'), false);
});

test('upper and base corner cabinets give their first and attached doors different hinges', () => {
  for (const kind of ['corner', 'wall-corner']) {
    const hardware = hardwareFor({ kind, width: 600, doors: 2, hinge: 'offset' });
    assert.deepEqual(hardware.get('180° hinge'), [1, 'pair']);
    assert.deepEqual(hardware.get('90° hinge'), [1, 'pair']);
    assert.equal(hardware.has('0° hinge'), false);
    assert.equal(hardware.has('8° hinge'), false);
    assert.deepEqual(hardware.get('5/8″ screw'), [24, 'pc']);
    assert.deepEqual(hardware.get('6″ handle'), kind === 'wall-corner' ? [2, 'pc'] : undefined);
  }
  const upper = hardwareFor({ kind: 'wall-corner', width: 600, doors: 3, hinge: 'offset' });
  assert.deepEqual(upper.get('8° hinge'), [1, 'pair']);
  assert.deepEqual(upper.get('5/8″ screw'), [36, 'pc']);
  assert.deepEqual(upper.get('50 mm screw'), [4, 'pc']);
  assert.equal(hardwareFor({ kind: 'corner', doors: 1 }).has('90° hinge'), false);
});

test('the basket kit has three channel pairs and the cutlery insert adds no fascia or channel', () => {
  const kit = { kind: 'drawer', basket: true, basketSize: '21 × 18', slide: 18, frameVerticals: 0 };
  for (const drawers of ['', 3]) {
    const hardware = hardwareFor({ ...kit, drawers });
    assert.deepEqual(hardware.get('PVC cutlery tray'), [1, 'pc']);
    assert.deepEqual(hardware.get('18″ drawer channel'), [3, 'pair']);
    assert.deepEqual(hardware.get('5/8″ screw'), [52, 'pc']);
  }
  const extra = hardwareFor({ ...kit, basketFronts: 4 });
  assert.deepEqual(extra.get('18″ drawer channel'), [4, 'pair']);
  assert.deepEqual(extra.get('5/8″ screw'), [72, 'pc']);
  const pullout = hardwareFor({ kind: 'base', pulloutSize: '6 × 18', pulloutSlide: 18 });
  assert.deepEqual(pullout.get('18″ pullout channel'), [1, 'pair']);
  assert.deepEqual(pullout.get('5/8″ screw'), [20, 'pc']);
  const pending = hardwareFor({ kind: 'base', pullout: true });
  assert.deepEqual(pending.get('Pullout channel'), [1, 'pair']);
  assert.deepEqual(pending.get('36 mm screw'), pullout.get('36 mm screw'));
  assert.deepEqual(pending.get('5/8″ screw'), pullout.get('5/8″ screw'));
  const tandem = hardwareFor({ kind: 'drawer', drawerSystem: 'tandem', slide: 20, drawers: 1 });
  assert.deepEqual(tandem.get('20″ tandem basket'), [1, 'pair']);
  assert.equal(tandem.has('20″ drawer channel'), false);
  assert.deepEqual(tandem.get('5/8″ screw'), [22, 'pc']);
});

test('identified fittings keep draft quantities and export blank sizes', () => {
  const modules = [
    { ...newModule('C-1'), kind: 'base', pullout: true, confirmed: true },
    { ...newModule('C-2'), kind: 'drawer', drawers: 3, drawerSystem: 'tandem' },
    { ...newModule('C-3'), kind: 'drawer', drawers: 2, drawerSystem: 'metabox' },
    { ...newModule('C-4'), kind: 'drawer', basket: true },
  ];
  const rows = assemble(modules, initialRules, [], true);
  const pending = rows.filter(row => row.needsSize);
  assert.deepEqual(pending.map(row => [row.item, row.quantity, row.unit]), [
    ['Bottle pullout', 1, 'set'], ['Pullout channel', 1, 'pair'], ['Tandem basket', 3, 'pair'],
    ['Metabox channel', 2, 'pair'], ['Basket, 4″ plain', 1, 'pc'], ['Basket, 6″ plain', 1, 'pc'],
    ['Basket, 8″ Thali', 1, 'pc'], ['Drawer channel', 3, 'pair'],
  ]);
  assert.ok(pending.every(row => row.draftQuantity === row.quantity && !row.size));
  assert.match(exportRows(rows, 'Kitchen', false), /"Bottle pullout","1","set","1","C-1","","Size to confirm"/);
  assert.ok(missingDetails(modules[0], true).includes('pullout width × depth'));
  assert.ok(missingDetails(modules[0], true).includes('pullout channel length'));
});

test('specifying sizes replaces pending rows and keeps sized and pending fittings separate', () => {
  const first = { ...newModule('C-1'), kind: 'drawer', drawers: 3, drawerSystem: 'tandem' };
  const second = { ...first, id: 'C-2', drawers: 2, slide: 20 };
  const rows = assemble([first, second], initialRules, [], true).filter(row => row.item.toLowerCase().includes('tandem basket'));
  assert.deepEqual(rows.map(row => [row.item, row.quantity, row.size, row.needsSize]), [
    ['Tandem basket', 3, undefined, true], ['20″ tandem basket', 2, '20″', undefined],
  ]);
  first.slide = 20;
  const sized = assemble([first, second], initialRules, [], true).filter(row => row.item.toLowerCase().includes('tandem basket'));
  assert.deepEqual(sized.map(row => [row.item, row.quantity, row.size, row.needsSize]), [
    ['20″ tandem basket', 5, '20″', undefined],
  ]);
  const prior = normalizeProject({ name: 'Saved draft', semiModular: true, modules: [{ id: 'C-4', name: 'Bottle pullout bay', kind: 'base' }] });
  const saved = assemble(prior.modules, prior.rules, prior.extras, prior.semiModular);
  assert.deepEqual(saved.filter(row => row.needsSize).map(row => row.item), ['Bottle pullout', 'Pullout channel']);
});

test('kitchen consumables appear once on the whole list and honor existing manual entries', () => {
  const cabinets = ['C-1', 'C-2'].map(id => ({ ...newModule(id), kind: 'wall', confirmed: true }));
  const consumables = assemble(cabinets, initialRules, [], true).filter(row => row.sources.includes('Kitchen'));
  assert.deepEqual(consumables.map(row => [row.item, row.quantity, row.unit]), [['Ararite', 1, 'pc'], ['Hetex', 1, 'pc']]);
  const manual = [{ item: 'Aralite', unit: 'pc', quantity: 2, cabinetId: '' }];
  const rows = assemble(cabinets, initialRules, manual, true);
  assert.deepEqual(rows.filter(row => hardwareNameKey(row.item) === 'ararite').map(row => row.quantity), [2]);
  const single = assemble([cabinets[0]], initialRules, [], true, { includeKitchenConsumables: false });
  assert.ok(single.every(row => !row.sources.includes('Kitchen')));
});
