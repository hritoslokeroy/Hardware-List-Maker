import assert from 'node:assert/strict';
import test from 'node:test';
import { assemble } from '../web/hardware.js';
import { createExample, examples } from '../web/examples.js';

// Quantities checked against the five supplied order sheets in attachment order.
const checked = [
  { id: 'example-1', channel: '20″ drawer channel', fasteners: [180, 42, 42, 18, 36, 20], handles: 4, hinges: 8 },
  { id: 'example-2', channel: '18″ drawer channel', fasteners: [240, 42, 36, 18, 48, 22], handles: 6, hinges: 10 },
  { id: 'example-3', channel: '20″ drawer channel', fasteners: [170, 36, 30, 12, 48, 24], handles: 4, hinges: 8 },
  { id: 'example-4', channel: '20″ tandem basket', fasteners: [230, 42, 42, 30, 48, 16], handles: 10, hinges: 12 },
  { id: 'example-5', channel: '18″ drawer channel', fasteners: [150, 30, 30, 12, 36, 22], handles: 3, hinges: 7 },
];
const fasteners = ['5/8″ screw', '30 mm screw', '36 mm screw', '50 mm screw', '25 mm screw', '1 × 1 L bracket'];

for (const sample of checked) {
  test(sample.id + ' retains its transcribed totals and drawer fitting', () => {
    const example = examples.find(item => item.id === sample.id);
    assert.ok(example);
    const order = new Map(example.reference.map(item => [item[0], item.slice(1)]));
    assert.deepEqual(fasteners.map(item => order.get(item)[0]), sample.fasteners);
    assert.equal(order.get('6″ handle')[0], sample.handles);
    assert.equal(order.get('0° hinge')[0], sample.hinges);
    assert.deepEqual(order.get(sample.channel).slice(0, 2), [3, 'pair']);
    const project = createExample(example);
    const hardware = assemble(project.modules, project.rules, project.extras);
    const channel = hardware.find(item => item.item === sample.channel);
    assert.equal(channel.quantity, 3);
    assert.equal(channel.draftQuantity, 3);
    assert.ok(project.modules.every(cabinet => !cabinet.confirmed));
  });
}

test('ambiguous units and excluded basket marks stay visible in comparisons', () => {
  const [first, second, , fourth] = examples;
  assert.match(first.reference.find(item => item[0] === '6″ handle')[3], /18 pc/);
  assert.equal(second.reference.find(item => item[0] === '0° hinge')[2], '');
  const order = new Map(fourth.reference.map(item => [item[0], item.slice(1, 3)]));
  assert.equal(order.has('PVC cutlery tray'), false);
  assert.deepEqual(order.get('6 × 18 3-shelf bottle pullout'), [1, 'set']);
  assert.deepEqual(order.get('18″ pullout channel'), [1, 'pair']);
});
