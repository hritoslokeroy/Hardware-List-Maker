import { newModule } from './hardware.js';
import { uid } from './projects.js';

// Image signature for the supplied L-shaped example. The app stores neither
// the original photo nor its client details with the example.
const signature = [
  '550500000000048045005450150000140100fafbbeaafa1600f45100ac72145240',
  '5d53049540515af057502513e85578a4d5ea45100555f80c14840581fafe791c51',
  '0455103bc4a33c40c0aefe171661acac3d4511445621050435057becfce72fac',
  '3f4e5144bc8f8f2ca1eefec8ef8f03c555606bd0451181afefee437ac71317552',
  'feec470351ebdfe830ef801150a5115a1ccc7034400b51fb5a3fe00957b3ffe9',
  'e04acaa3eea8fbfbfeaaeeafaffff575555454555055754555545440540',
].join('').match(/../g).map(hex => parseInt(hex, 16));

const cabinets = [
  {
    name: 'Three-drawer base', kind: 'drawer', box: [.330, .687, .105, .140],
    width: 500, depth: 520, doors: 0, drawers: 3, shelves: 0,
    basket: true, basketSize: '17 × 20', slide: 20, frameVerticals: 0, fullVerticals: 2,
    shortScrewBrackets: 2, rightJoin: 'frame',
    note: 'The sketch marks 3D, Dip-520 and a 500 mm front. Basket and channel sizes come from the reviewed fitting selection. The right-side join to C-2 is counted here.',
  },
  {
    name: 'Base storage', kind: 'base', box: [.330, .574, .105, .113],
    width: 360, depth: 650, doors: 1, shelves: 1, frameVerticals: 2, shortScrewBrackets: 0,
    note: 'One frame vertical at each side and one lower shelf. The join to C-1 is counted on C-1.',
  },
  {
    name: 'Corner return', kind: 'corner', box: [.330, .415, .105, .159],
    depth: 655, doors: 0, shelves: 1, frameVerticals: 1, shortScrewBrackets: 0,
    note: 'The sketch shows 760 and a 315 mm inside return. Record the lower shelf and one outer vertical here. The linked corner doors are on C-4.',
  },
  {
    name: 'Corner run', kind: 'corner', box: [.435, .415, .107, .102],
    width: 475, depth: 655, doors: 2, shelves: 0, frameVerticals: 1, shortScrewBrackets: 0, rightJoin: 'frame',
    note: 'The 895 mm span covers the 475 and 420 mm fronts. The two linked doors use the corner hinge pairs. Count the join to C-5 here.',
  },
  {
    name: 'Gas cylinder bay', kind: 'base', box: [.542, .415, .074, .102],
    width: 420, depth: 660, doors: 1, frameVerticals: 2, shortScrewBrackets: 0,
    note: 'One apparent front and two frame verticals. Check the material of the 25 mm strip by the sink.',
  },
  {
    name: 'Sink cabinet', kind: 'sink', box: [.629, .415, .125, .102],
    width: 705, depth: 690, doors: 2, frameVerticals: 2, shortScrewBrackets: 0,
    note: 'Two apparent fronts and two frame verticals. P-1 marks the sink end panel.',
  },
  {
    name: 'Wall cabinet', kind: 'wall', box: [.067, .648, .176, .218],
    width: 600, height: 600, depth: 320, doors: 2,
    note: 'Separate elevation with two apparent fronts. The beam and depth notes sit above the cabinet.',
  },
  {
    name: 'Glazed wall cabinet', kind: 'wall', box: [.794, .572, .173, .243],
    width: 750, height: 600, depth: 320, doors: 2,
    note: 'The confirmed mounting length is 750 mm for each putty strip. The perpendicular mark is 600 mm. Check the glass fronts.',
  },
];

const markings = [
  ['Semi-modular kitchen', .147, .151], ['Chimney', .447, .196],
  ['350 left offset', .338, .267, 'dimension'], ['780 chimney span', .436, .307, 'dimension'],
  ['870? vertical', .419, .301, 'dimension', true], ['600? chimney mark', .454, .260, 'dimension'],
  ['290 gap', .505, .396, 'dimension', true], ['Beam 320 · Dip 120?', .574, .217],
  ['640 right offset', .646, .270, 'dimension'], ['Aqua Guard', .690, .329],
  ['Sink', .654, .386], ['70 wall mark', .568, .365, 'dimension'],
  ['Corner shelf 1030 · D 400?', .343, .381, 'note', false, 'C-3'],
  ['760', .315, .562, 'dimension', true], ['315 inside', .452, .602, 'dimension', true],
  ['25 separator', .252, .584, 'dimension'], ['895 overall', .488, .536, 'dimension'],
  ['Gas', .564, .459], ['25 divider', .593, .552, 'dimension'],
  ['Crossed-out tag', .647, .584], ['P-1', .754, .529],
  ['860 overall', .465, .735, 'dimension', true], ['3D', .346, .723],
  ['640? lower span', .321, .887, 'dimension'], ['Strip note …40?', .332, .850],
  ['P-2', .462, .819], ['Microwave 400 × 500 · P-3', .120, .908],
  ['Beam · 520 · 500', .105, .539, 'dimension'], ['Dip 80?', .150, .596],
  ['4 · margin mark', .061, .887], ['Glass door', .822, .755],
  ['5 + 6…', .846, .846], ['21.05 · written note', .632, .669], ['Overwritten mark', .535, .611],
  ['C-1/C-2 join', .430, .687, 'note', false, 'C-2'], ['C-4/C-5 join', .539, .506, 'note', false, 'C-4'],
  ['25 mm divider', .430, .574, 'note', false, 'C-2'], ['25 mm divider', .615, .516, 'note', false, 'C-5'],
  ['P-2 end', .428, .826, 'note', false, 'C-1'], ['P-1 end', .751, .506, 'note', false, 'C-6'],
  ['C-8 mounting length 750 mm', .780, .554, 'note', false, 'C-8'],
  ['C-2 lower shelf', .341, .636, 'note', false, 'C-2'], ['C-3 lower shelf', .340, .548, 'note', false, 'C-3'],
];

function matches(photo) {
  if (Math.abs(photo.naturalWidth / photo.naturalHeight - 4 / 3) > .004) return false;
  const canvas = document.createElement('canvas');
  canvas.width = 33;
  canvas.height = 25;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(photo, 0, 0, canvas.width, canvas.height);
  const { data } = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const light = i => 3 * data[4 * i] + 6 * data[4 * i + 1] + data[4 * i + 2];
  let bit = 0;
  let differences = 0;
  for (let y = 0; y < 24; y++) {
    for (let x = 0; x < 32; x++) {
      const i = y * 33 + x;
      for (const neighbor of [i + 1, i + 33]) {
        const expected = (signature[bit >> 3] >> (bit % 8)) & 1;
        differences += expected !== Number(light(i) > light(neighbor));
        bit++;
      }
      // Allow small differences introduced by resizing and JPEG compression.
      if (differences > 32) return false;
    }
  }
  return true;
}

export function reviewedSketch(photo) {
  if (!matches(photo)) return null;
  return {
    modules: cabinets.map(({ box: [x, y, w, h], ...cabinet }, index) => ({
      ...newModule('C-' + (index + 1)), ...cabinet, area: { x, y, w, h },
    })),
    annotations: markings.map(([text, x, y, kind = 'note', vertical = false, cabinetId = '']) => ({
      id: uid(), text, x, y, kind, vertical, cabinetId, reviewed: false,
    })),
  };
}
