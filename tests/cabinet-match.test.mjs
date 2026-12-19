import assert from 'node:assert/strict';
import test from 'node:test';
import { matchCutListOutlines } from '../web/cabinet-match.js';
import { applyCutList } from '../web/cut-list.js';

const part = (name, length, width, quantity = 1) => ({ name, length, width, quantity, page: 1 });
const cabinet = (id, parts, dimensions = {}) => ({ id, parts, dimensions, warnings: [] });
const outline = (x, y, w, h, rowDividers = [], columnDividers = []) => ({
  area: { x, y, w, h }, rowDividers, columnDividers, votes: 4,
});
const sides = [part('Left Side Panel', 713, 528), part('Right Side Panel', 713, 528)];

test('cut-list front heights identify a drawer stack and place its matching adjacent bay', () => {
  const modules = applyCutList([], { cabinets: [
    cabinet('C-11', [...sides, part('Plain Door', 650, 230)]),
    cabinet('C-14', [...sides, part('Plain Door', 130, 595), part('Plain Door', 160, 595), part('Plain Door', 275, 595)]),
  ] });
  assert.equal(modules[1].kind, 'drawer');
  assert.equal(modules[1].drawers, 3);
  assert.equal(modules[1].doors, 0);
  assert.equal(modules[1].slide, '');
  const stack = outline(.4, .32, .18, .10, [.24, .53]);
  const bay = outline(.334, .32, .066, .10);
  const drawing = [outline(.08, .09, .19, .12), stack, bay];
  assert.deepEqual(matchCutListOutlines(modules, drawing, 4 / 3).map(match => [match.cabinet.id, match.area]), [
    ['C-14', stack.area], ['C-11', bay.area],
  ]);
});

test('aligned sections can reconstruct a tall three-door cabinet', () => {
  const [wall] = applyCutList([], { cabinets: [
    cabinet('C-21', [part('Wooden Frame Door', 555, 428.3, 3)], { width: 560, height: 1300, depth: 300 }),
  ] });
  const sections = [
    outline(.11, .34, .09, .09), outline(.11, .43, .09, .09), outline(.11, .52, .09, .09),
  ];
  const matches = matchCutListOutlines([wall], sections, 4 / 3);
  assert.equal(matches.length, 1);
  assert.ok(Math.abs(matches[0].area.h - .27) < .001);
  assert.equal(matches[0].cabinet.id, 'C-21');
  assert.equal(matches[0].frontAxis, 'row');
});

test('similar wall elevations and an area occupied by a manual edit stay unresolved', () => {
  const modules = applyCutList([], { cabinets: [
    cabinet('C-31', [part('Plain Door', 730, 380, 2)], { width: 735, height: 770, depth: 300 }),
    cabinet('C-32', [part('Plain Door', 700, 340, 2)], { width: 725, height: 625, depth: 300 }),
  ] });
  const candidate = outline(.12, .12, .18, .24, [.5]);
  assert.deepEqual(matchCutListOutlines(modules, [candidate], 4 / 3), []);
  const placed = { ...modules[0], unplaced: false, confirmed: true, area: candidate.area };
  assert.deepEqual(matchCutListOutlines([placed, modules[1]], [candidate], 4 / 3), []);
  assert.equal(modules[1].unplaced, true);
});

test('one divider cannot match two doors with incompatible cut-front proportions', () => {
  const [wall] = applyCutList([], { cabinets: [
    cabinet('C-41', [part('Plain Door', 735, 245, 2)], { width: 740, height: 500, depth: 300 }),
  ] });
  const sideways = outline(.10, .10, .16, .15, [.5]);
  const wrongAxis = outline(.65, .36, .12, .13, [], [.5]);
  assert.deepEqual(matchCutListOutlines([wall], [wrongAxis], 4 / 3), []);
  assert.deepEqual(matchCutListOutlines([wall], [sideways, wrongAxis], 4 / 3).map(match => match.area), [sideways.area]);
});
