import { initialRules, newModule } from './hardware.js';

const cabinet = (id, name, kind, area, measurements = {}, fittings = {}, note = '') =>
  ({ ...newModule('C-' + id), name, kind, area, ...measurements, ...fittings, note });

const dimension = (text, x, y, vertical = false) => ({ kind: 'dimension', text, x, y, vertical });
const note = (text, x, y) => ({ kind: 'note', text, x, y, vertical: false });

const drawers = (slide, basketSize, drawerSystem = 'slides') => ({
  doors: 0, drawers: 3, shelves: 0, slide, drawerSystem, basket: Boolean(basketSize), basketSize,
});

const basketOrder = (size, slide, sizeNote = '') => [
  [size + ' basket, 4″ plain', 1, 'pc', sizeNote],
  [size + ' basket, 6″ plain', 1, 'pc', sizeNote],
  [size + ' basket, 8″ Thali', 1, 'pc', sizeNote],
  ['PVC cutlery tray', 1, 'pc'],
  [slide + '″ drawer channel', 3, 'pair'],
];

const screws = (short, mm30, mm36, mm50, mm25, l, note50 = '') => [
  ['5/8″ screw', short, 'pc'], ['30 mm screw', mm30, 'pc'], ['36 mm screw', mm36, 'pc'],
  ['50 mm screw', mm50, 'pc', note50], ['25 mm screw', mm25, 'pc'], ['1 × 1 L bracket', l, 'pc'],
];

export const examples = [
  {
    id: 'example-1', title: 'L-shaped kitchen', subtitle: '17 × 20 baskets · 20″ channels',
    note: 'The 6″ handle line shows 4 pieces. A separate “+18 pc” note is nearby and needs confirmation. The shelf item wording and the 50 mm fastener quantity are also unclear.',
    cabinets: [
      cabinet(1, 'Three-drawer base', 'drawer', [.15, .67, .16, .19], { width: 500, depth: 520 }, drawers(20, '17 × 20')),
      cabinet(2, 'Base storage', 'base', [.15, .51, .16, .16], { width: 360 }),
      cabinet(3, 'Corner return', 'corner', [.15, .34, .16, .17], { depth: 655 }),
      cabinet(4, 'Corner run', 'corner', [.31, .34, .20, .17], { width: 475 }, {}, 'Confirm whether C-3 and C-4 share a corner door.'),
      cabinet(5, 'Gas cylinder bay', 'base', [.51, .34, .17, .17], { width: 420, depth: 660 }),
      cabinet(6, 'Sink cabinet', 'sink', [.68, .34, .22, .17], { width: 705, depth: 690 }, { doors: 2 }),
      cabinet(7, 'Wall cabinet', 'wall', [.41, .66, .20, .18], { width: 600, depth: 320, height: 600 }),
      cabinet(8, 'Glazed wall cabinet', 'wall', [.66, .66, .20, .21], { width: 600, depth: 320, height: 750 }, {}, 'Confirm hardware for glass fronts.'),
    ],
    annotations: [
      note('Semi-modular kitchen', .15, .14), note('Chimney', .49, .19), dimension('780', .49, .24),
      note('Aqua Guard', .73, .21), dimension('640', .74, .26), note('Sink', .80, .30),
      note('Corner shelf', .27, .29), dimension('895 overall', .49, .56),
      note('Microwave 400 × 500', .15, .92), note('Glass door', .70, .93),
      dimension('860 overall', .09, .68, true), dimension('655', .21, .31),
      dimension('1030 shelf note', .35, .59), note('P-1 · P-2 · P-3 panel tags', .61, .91),
    ],
    reference: [
      ...basketOrder('17 × 20', 20),
      ['6″ handle', 4, 'pc', 'Check separate +18 pc notation.'], ['Shelf bottom', 8, 'pc', 'Wording unclear on sheet.'],
      ['PVC corner', 8, 'pc'], ['180° hinge', 1, 'pair'], ['90° hinge', 1, 'pair'], ['0° hinge', 8, 'pair'],
      ['Microwave shelf bracket', 1, 'pair'],
      ...screws(180, 42, 42, 18, 36, 20, 'Appears to read 18. Confirm from sheet.'),
      ['Aralight', 1, 'pc', 'Check handwritten product name.'], ['Hetex', 1, 'pc'],
    ],
  },
  {
    id: 'example-2', title: 'Long corner run', subtitle: '21 × 18 baskets · 18″ channels',
    note: 'The basket width appears to be 21 inches. The sheet gives hinge quantities, with units left blank.',
    cabinets: [
      cabinet(1, 'Gas cylinder bay', 'base', [.16, .40, .19, .18], {}, {}, 'Confirm width and front details.'),
      cabinet(2, 'Three-drawer base', 'drawer', [.35, .40, .19, .18], { width: 600, depth: 500 }, drawers(18, '21 × 18')),
      cabinet(3, 'Base storage', 'base', [.54, .40, .19, .18], { width: 710 }),
      cabinet(4, 'Base storage', 'base', [.73, .40, .16, .18], { width: 610 }),
      cabinet(5, 'Corner return', 'corner', [.16, .58, .19, .13]),
      cabinet(6, 'Sink return', 'sink', [.16, .71, .19, .18], {}, {}, 'The drawing marks 720 and 570 at the return. Verify which applies to the cabinet.'),
      cabinet(8, 'Right wall cabinet', 'wall', [.59, .12, .28, .16], { width: 1080, depth: 320, height: 750 }),
      cabinet(10, 'Left wall cabinet', 'wall', [.17, .12, .27, .16], { width: 900, depth: 320, height: 750 }),
    ],
    annotations: [
      note('Chimney', .50, .19), dimension('800', .50, .24), note('Gas', .21, .37),
      dimension('740 return', .29, .65), dimension('720', .24, .94), dimension('570', .11, .79, true),
      dimension('280', .35, .62), dimension('Walkway 600', .65, .32),
      note('Check C-7, C-9 and panel callouts', .62, .74),
      note('Sizing notes: 570, 320, 280, 600, 710, 610, 480', .58, .86),
    ],
    reference: [
      ...basketOrder('21 × 18', 18, 'Basket width is a tentative reading.'),
      ['6″ handle', 6, 'pc'], ['Shelf bottom', 16, '', 'Written as SELF BOTTOM.'],
      ['180° hinge', 1, ''], ['90° hinge', 1, ''], ['0° hinge', 10, ''], ['8 hinge', 2, '', 'Verify model.'],
      ...screws(240, 42, 36, 18, 48, 22), ['Aralite', 1, ''], ['Hetex', 1, ''],
    ],
  },
  {
    id: 'example-3', title: 'Corner kitchen with microwave shelf', subtitle: '17 × 20 baskets · microwave shelf bracket',
    note: 'The microwave line appears to say 1 set, with a handwritten annotation. Confirm before ordering. The 90° and 180° hinge units are blank.',
    cabinets: [
      cabinet(1, 'Corner return', 'corner', [.16, .44, .17, .22]),
      cabinet(2, 'Sink return', 'sink', [.16, .66, .17, .23]),
      cabinet(3, 'Gas cylinder bay', 'base', [.33, .37, .16, .17]),
      cabinet(4, 'Base storage', 'base', [.49, .37, .13, .17], { width: 360 }),
      cabinet(5, 'Three-drawer base', 'drawer', [.62, .37, .17, .17], { width: 500 }, drawers(20, '17 × 20')),
      cabinet(6, 'End base cabinet', 'base', [.79, .37, .13, .17]),
      cabinet(8, 'Right wall cabinet', 'wall', [.61, .13, .26, .16]),
      cabinet(10, 'Left wall cabinet', 'wall', [.18, .13, .23, .16]),
    ],
    annotations: [
      note('Chimney', .49, .22), note('Microwave shelf', .73, .32),
      note('C-7 and C-9 callouts to check', .52, .66), dimension('1290 noted across run', .59, .58),
      dimension('750', .23, .09), dimension('755 near return', .24, .94),
      note('Piece notes: 463, 663, 770, 490, 500, 360, 380, 490, 570', .59, .78),
      note('P-1 · P-2 · P-3 · P-4 · P-5 panel tags', .59, .86),
    ],
    reference: [
      ...basketOrder('17 × 20', 20), ['6″ handle', 4, 'pc'], ['Shelf bottom', 8, 'pc'],
      ['Microwave shelf bracket', 1, 'set', 'Check the note on this row.'],
      ['180° hinge', 1, ''], ['90° hinge', 1, ''], ['0° hinge', 8, 'pair'],
      ...screws(170, 36, 30, 12, 48, 24), ['Aralite', 1, ''], ['Hetex', 1, ''],
    ],
  },
  {
    id: 'example-4', title: 'Tandem and bottle pullout', subtitle: '20″ tandem · 6 × 18 pullout',
    note: 'The 3D basket and standard channel rows are crossed out. Keep the three tandem pairs and the separate 18″ pullout channel. Confirm the pullout bay.',
    cabinets: [
      cabinet(1, 'Sink return', 'sink', [.69, .63, .17, .20]),
      cabinet(2, 'Corner return', 'corner', [.69, .49, .17, .14]),
      cabinet(3, 'Bottle pullout', 'base', [.69, .83, .17, .09], {}, { pulloutSize: '6 × 18', pulloutSlide: 18 }, 'Placement is provisional. Check this callout in the sketch.'),
      cabinet(4, 'Corner cabinet', 'corner', [.53, .36, .33, .13]),
      cabinet(5, 'Tandem drawer stack', 'drawer', [.23, .36, .30, .13], { width: 750, depth: 580 }, drawers(20, '', 'tandem')),
      cabinet(6, 'Right wall cabinet', 'wall', [.63, .10, .23, .17], { width: 700, depth: 320 }),
      cabinet(7, 'Center wall cabinet', 'wall', [.40, .10, .23, .17], { width: 800 }),
      cabinet(8, 'Left wall cabinet', 'wall', [.18, .10, .22, .17], { width: 750, height: 600 }),
      cabinet(9, 'Separate wall cabinet', 'wall', [.19, .65, .25, .20], { width: 800, depth: 320, height: 750 }),
      cabinet(10, 'Separate cabinet callout', 'unknown', [.48, .68, .14, .17], {}, {}, 'Check type and whether this tag is a separate unit.'),
    ],
    annotations: [
      note('Pipe cover', .49, .06), note('Cover', .48, .15),
      note('TD-3 · BT-1', .40, .54), dimension('320 return', .62, .54),
      note('Sink', .91, .70), dimension('750', .92, .76, true),
      dimension('1750 cover run', .52, .30), note('P-1 and P-2 panel tags', .52, .94),
    ],
    reference: [
      ['6 × 18 3-shelf bottle pullout', 1, 'set'], ['18″ pullout channel', 1, 'pair'],
      ['20″ tandem basket', 3, 'pair'], ['6″ handle', 10, 'pc'], ['Shelf bottom', 12, ''],
      ['180° hinge', 1, ''], ['90° hinge', 1, ''], ['0° hinge', 12, ''],
      ...screws(230, 42, 42, 30, 48, 16), ['Aralite', 1, 'pc'], ['Hetex', 1, 'pc'],
    ],
  },
  {
    id: 'example-5', title: 'Right-return kitchen', subtitle: '21 × 18 baskets · 18″ channels',
    note: 'The sheet shows 3 handles, 7 on the 0° hinge row and 150 screws on the 5/8″ row. Verify any hinge unit left blank.',
    cabinets: [
      cabinet(1, 'Corner cabinet', 'corner', [.57, .37, .24, .16]),
      cabinet(2, 'Base storage', 'base', [.36, .37, .21, .16], { width: 585 }),
      cabinet(3, 'Three-drawer base', 'drawer', [.14, .37, .22, .16], { width: 630, depth: 500 }, drawers(18, '21 × 18')),
      cabinet(4, 'Corner return', 'corner', [.65, .53, .16, .13]),
      cabinet(5, 'Sink return', 'sink', [.65, .66, .16, .20], { width: 580 }),
      cabinet(6, 'Separate wall cabinet', 'wall', [.37, .68, .19, .18], { width: 600, depth: 320, height: 500 }),
      cabinet(7, 'Wall cabinet', 'wall', [.17, .13, .29, .16], { width: 780, depth: 320, height: 600 }),
    ],
    annotations: [
      note('Chimney', .55, .18), dimension('750', .55, .25),
      note('3D', .20, .35), note('920 × 300 shelf', .79, .31),
      dimension('180', .61, .57), dimension('385', .85, .57, true), note('Sink', .89, .73),
      dimension('785 return', .72, .90), note('P-1 · P-2 · P-3 panel tags', .43, .60),
      note('Piece notes: 750, 463, 800, 630, 585, 180, 385, 580', .45, .94),
    ],
    reference: [
      ...basketOrder('21 × 18', 18), ['6″ handle', 3, '', 'Quantity written without unit.'], ['Shelf bottom', 8, ''],
      ['180° hinge', 1, ''], ['90° hinge', 1, ''], ['0° hinge', 7, ''],
      ...screws(150, 30, 30, 12, 36, 22), ['Aralite', 1, ''], ['Hetex', 1, ''],
    ],
  },
];

export function createExample(example) {
  return {
    key: example.id, name: example.title, sample: example.id,
    modules: example.cabinets.map(({ area: box, ...cabinet }) => ({
      ...cabinet, area: { x: box[0], y: box[1], w: box[2], h: box[3] },
    })),
    annotations: example.annotations.map((annotation, index) => ({
      ...annotation, id: 'note-' + index, reviewed: false,
    })),
    rules: structuredClone(initialRules), extras: [], image: '', checked: false,
  };
}
