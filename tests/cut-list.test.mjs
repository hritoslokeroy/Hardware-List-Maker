import assert from 'node:assert/strict';
import test from 'node:test';
import { applyCutList, cutListFittingCandidate, parseCutList } from '../web/cut-list.js';
import { readCabinet } from '../web/cabinet-scan.js';
import { applyFittingCallout, fittingCallout } from '../web/fitting-scan.js';
import { assemble, newModule } from '../web/hardware.js';
import { emptyProject, normalizeProject } from '../web/projects.js';

function page(...rows) {
  return rows.flatMap((columns, row) => columns.map((text, column) => ({ text, x: 50 * column, y: 700 - 20 * row }))).reverse();
}

const list = () => parseCutList([
  page(
    ['C8', '750 × 300 × 600'],
    ['S NO', 'CABINET_NAME', 'PART_NAME', 'CUT_LENGTH', 'CUT_WIDTH', 'QTY'],
    ['10', 'c8', 'Left Door', '595.0', '370.0', '1'],
    ['11', 'c8', 'Right Door', '595.0', '370.0', '1'],
    ['12', 'c5', 'Drawer Bottom Panel', '390', '570', '2'],
  ),
  page(
    ['13', 'C-5', 'Drawer Bottom Panel', '390', '570', '1'],
    ['14', 'C-5', 'Drawer Back Support', '250', '390', '3'],
    ['15', 'c8', 'Fixed Shelf', '713', '248.1', '1'],
    ['15', 'p2', '1755', '205', '1'],
  ),
], 'Workshop cut list.pdf');

test('cut list reads continuation pages, repeated parts and separate panel IDs', () => {
  const parsed = list();
  assert.deepEqual(parsed.cabinets.map(entry => entry.id), ['C-5', 'C-8']);
  const wall = parsed.cabinets[1];
  assert.deepEqual(wall.dimensions, { width: 750, depth: 300, height: 600 });
  assert.equal(wall.parts[2].width, 248.1);
  assert.equal(parsed.panels[0].id, 'P-2');
  assert.equal(parsed.panels[0].length, 1755);
  const draft = applyCutList([], parsed);
  assert.equal(draft[0].drawers, 3);
  assert.equal(draft[0].width, '');
  assert.equal(draft[1].doors, 2);
  assert.ok(draft.every(cabinet => cabinet.unplaced && !cabinet.confirmed));
});

test('cut list matches separately printed quantity pages to the part rows', () => {
  const pages = [
    page(
      ['C7', '560 × 300 × 1300'],
      ['S NOCABINET_NAME', 'PART_NAME', 'CUT_LENGTH', 'CUT_WIDTH'],
      ['11', 'C7', 'Plain Door', '555.0', '428.3'],
      ['12', 'P1', 'End Panel', '738', '30'],
    ),
    page(['13', 'C7', 'Fixed Shelf', '839', '248']),
    page([], ['QTY'], ['3'], ['1']),
    page(['2']),
  ];
  const parsed = parseCutList(pages, 'Split cut list.pdf');
  assert.deepEqual(parsed.cabinets[0].dimensions, { width: 560, depth: 300, height: 1300 });
  assert.deepEqual(parsed.cabinets[0].parts, [
    { name: 'Plain Door', length: 555, width: 428.3, quantity: 3, page: 1 },
    { name: 'Fixed Shelf', length: 839, width: 248, quantity: 2, page: 2 },
  ]);
  assert.equal(parsed.panels[0].quantity, 1);
  assert.throws(() => parseCutList(pages.slice(0, 3), 'Incomplete cut list.pdf'), /separate quantity pages/);
  assert.throws(() => parseCutList([...pages.slice(0, 3), page([], ['2'])], 'Offset cut list.pdf'), /separate quantity pages/);
});

test('numbered sizes and wrapped cut list headers retain upper cabinet hanging dimensions', () => {
  const cutList = parseCutList([
    page(
      ['1', 'C-21', '900x300x600'],
      ['2', 'C-22', '1392 x 300 x 600'],
      ['3', 'C-23', '348 × 300 × 600'],
      ['CUT_LENG', 'CUT_WID'],
      ['S NO', 'CABINET_NAME', 'PART_NAME', 'QTY'],
      ['TH', 'TH'],
      ['1', 'C-21', 'Plain Door', '295', '595', '3'],
      ['2', 'C-22', 'Left Door', '343', '595', '4'],
    ),
    page(['3', 'C-23', 'Plain Door', '343', '595', '1'], ['4', 'P2', 'End Panel', '63', '798', '1']),
  ], 'Numbered sizes.pdf');
  const cabinets = applyCutList([], cutList);
  assert.deepEqual(cabinets.map(cabinet => [cabinet.kind, cabinet.width, cabinet.depth, cabinet.height]), [
    ['wall', 900, 300, 600], ['wall', 1392, 300, 600], ['wall', 348, 300, 600],
  ]);
  assert.equal(cutList.panels.length, 1);
  const items = assemble(cabinets, [], [], true);
  assert.equal(items.find(row => row.item === '30 mm screw').quantity, 20);
  assert.equal(items.find(row => row.item === '50 mm screw').quantity, 20);
});

test('cut list matches real IDs and replaces guessed outlines without moving manual cabinet edits', () => {
  const manualArea = { x: .12, y: .1, w: .2, h: .2 };
  const pdfArea = { x: .4, y: .3, w: .25, h: .35 };
  const current = [
    { ...newModule('C-5'), area: manualArea, sketchOutline: true, sketchGenerated: true },
    { ...newModule('C-19'), area: manualArea, sketchOutline: true, sketchGenerated: true },
    { ...newModule('C8'), area: manualArea, width: 751, kind: 'wall' },
  ];
  const hints = new Map([['C-5', { kind: 'drawer', area: pdfArea, drawerSystem: 'tandem' }]]);
  const applied = applyCutList(current, list(), hints);
  assert.deepEqual(applied.map(cabinet => cabinet.id), ['C-5', 'C8']);
  assert.equal(applied[0].drawerSystem, 'tandem');
  assert.deepEqual(applied[0].area, pdfArea);
  assert.equal(applied[1].width, 751);
  assert.equal(applied[1].depth, 300);
  assert.deepEqual(applied[1].area, manualArea);
  assert.ok(applied[1].cutList.warnings.some(warning => warning.includes('750 for width')));
});

test('restored backups retain cut list evidence and unplaced status for new layouts', () => {
  const project = emptyProject('PDF test');
  const cutList = list();
  project.modules = applyCutList([], cutList);
  project.cutList = { name: cutList.name, panelCount: cutList.panels.length };
  const restored = normalizeProject(JSON.parse(JSON.stringify(project)));
  assert.deepEqual(restored.cutList, project.cutList);
  assert.deepEqual(restored.modules.map(cabinet => cabinet.cutList), project.modules.map(cabinet => cabinet.cutList));
  assert.ok(restored.modules.every(cabinet => cabinet.unplaced && !cabinet.area));
});

test('image-only and unrecognized sheets return useful import errors', () => {
  assert.throws(() => parseCutList([[]], 'Scan.pdf'), /no selectable text/);
  assert.throws(() => parseCutList([page(['Invoice total', '80'])], 'Other.pdf'), /No cabinet rows/);
});

test('sketch callouts and named cut list parts identify fittings before a size is entered', () => {
  const read = text => readCabinet([{ text, confidence: 90, box: [0, 0, 40, 10] }]).details;
  assert.deepEqual(read('BT-1'), { pullout: true, kind: 'base' });
  assert.deepEqual(read('TD-3'), { drawers: 3, kind: 'drawer', drawerSystem: 'tandem' });
  assert.deepEqual(read('3D basket'), { basket: true, kind: 'drawer' });
  const cutList = parseCutList([page(
    ['S NO', 'CABINET NAME', 'PART NAME', 'CUT LENGTH', 'CUT WIDTH', 'QTY'],
    ['11', 'C-11', 'Bottle pullout front', '695', '195', '1'],
    ['12', 'C-12', 'Metabox drawer bottom panel', '390', '470', '2'],
    ['13', 'C-13', '3D basket fascia', '170', '550', '1'],
  )], 'Workshop cut list.pdf');
  const [pullout, drawer, basket] = applyCutList([], cutList);
  assert.equal(pullout.pullout, true);
  assert.equal(pullout.pulloutSize, '');
  assert.equal(drawer.drawerSystem, 'metabox');
  assert.equal(drawer.drawers, 2);
  assert.equal(drawer.slide, '');
  assert.equal(basket.basket, true);
  assert.equal(basket.basketSize, '');
});

test('short sketch callouts distinguish fittings from cut-list fronts after placement', () => {
  const sidePanels = [['Left Side Panel', '715', '500', '1'], ['Right Side Panel', '715', '500', '1']];
  const cutList = parseCutList([page(
    ['S NO', 'CABINET_NAME', 'PART_NAME', 'CUT_LENGTH', 'CUT_WIDTH', 'QTY'],
    ['1', 'C-21', 'Plain Door', '670', '240', '1'],
    ['2', 'C-21', ...sidePanels[0]],
    ['3', 'C-21', ...sidePanels[1]],
    ['4', 'C-22', 'Plain Door', '135', '510', '1'],
    ['5', 'C-22', 'Plain Door', '190', '510', '1'],
    ['6', 'C-22', 'Plain Door', '250', '510', '1'],
    ['7', 'C-22', ...sidePanels[0]],
    ['8', 'C-22', ...sidePanels[1]],
  )], 'Workshop cut list.pdf');
  const cabinets = applyCutList([], cutList);
  assert.ok(cabinets.every(cabinet => !cutListFittingCandidate(cabinet)));
  const [base, drawers] = cabinets.map(cabinet => ({ ...cabinet, unplaced: false }));
  assert.equal(cutListFittingCandidate(base), 'pullout');
  assert.equal(cutListFittingCandidate(drawers), 'basket');
  assert.equal(cutListFittingCandidate({ ...drawers, drawerSystem: 'tandem' }), '');
  assert.equal(cutListFittingCandidate({ ...base, sketchGenerated: false }), '');
  assert.equal(cutListFittingCandidate({ ...base, confirmed: true }), '');
  assert.equal(fittingCallout([{ text: '3D view', confidence: 90 }], 'basket'), '');
  assert.equal(fittingCallout([{ text: '3D 500', confidence: 56 }], 'basket'), '3D 500');
  assert.equal(fittingCallout([{ text: 'T.D. (2)', confidence: 60 }], 'tandem', 2), 'T.D. (2)');
  assert.equal(fittingCallout([{ text: 'TD-3', confidence: 60 }], 'tandem', 2), '');
  assert.equal(fittingCallout([{ text: 'BT', confidence: 10 }], 'pullout'), '');
  const bottleLabel = fittingCallout([{ text: 'B.T.', confidence: 47 }], 'pullout');
  const basketLabel = fittingCallout([{ text: '3 D', confidence: 60 }], 'basket');
  assert.equal(bottleLabel, 'B.T.');
  assert.equal(basketLabel, '3 D');
  const bottle = applyFittingCallout(base, 'pullout', bottleLabel);
  const kit = applyFittingCallout(drawers, 'basket', basketLabel);
  assert.deepEqual([bottle.pullout, bottle.doors, bottle.pulloutSize, bottle.pulloutSlide], [true, 0, '', '']);
  assert.deepEqual([kit.basket, kit.drawers, kit.basketSize, kit.slide], [true, 3, '', '']);
  assert.deepEqual(kit.ocr.evidence, ['3 D']);
  const [reimported] = applyCutList([{ ...bottle, sketchGenerated: true }, kit], cutList);
  assert.equal(reimported.doors, 0);
});
