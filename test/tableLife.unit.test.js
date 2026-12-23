import assert from 'node:assert/strict';
import { test } from 'node:test';
import { TableLife } from '../client/src/tableLife.js';

function fakeScene() {
  const seen = [];
  const makeRegular = (pose) => ({
    pose,
    _triggerReaction(ev) { seen.push([pose, ev]); }
  });
  return {
    seen,
    regulars: [makeRegular('pianista'), makeRegular('barman'), makeRegular('cliente')],
    stage: { glow: { material: { opacity: 0.22 } }, curtain: { rotation: { z: 0 } } },
    tablePropsGroup: { position: { y: 0 }, rotation: { z: 0 } },
    pileGroup: { position: { y: 0 } }
  };
}

test('TableLife.react propaga shot, liar e win a tutte le comparse e al palco', () => {
  const scene = fakeScene();
  const life = new TableLife(scene);

  life.react('shot');
  assert.deepEqual(scene.seen, [
    ['pianista', 'shot'],
    ['barman', 'shot'],
    ['cliente', 'shot']
  ]);
  assert.ok(Math.abs(life.lamp.vx) + Math.abs(life.lamp.vz) > 0, 'lo sparo muove la lampada');
  life.update(0.4);
  assert.ok(scene.stage.glow.material.opacity < 0.22, 'lo sparo abbassa per un attimo il palco');

  scene.seen.length = 0;
  life.react('liar');
  assert.deepEqual(scene.seen, [
    ['pianista', 'liar'],
    ['barman', 'liar'],
    ['cliente', 'liar']
  ]);

  scene.seen.length = 0;
  life.react('win');
  assert.deepEqual(scene.seen, [
    ['pianista', 'win'],
    ['barman', 'win'],
    ['cliente', 'win']
  ]);
  life.update(1.2);
  assert.ok(scene.stage.glow.material.opacity > 0.22, 'la vittoria scalda la luce del palco');

  // Eventi sconosciuti vengono ignorati senza errori
  scene.seen.length = 0;
  life.react('altro');
  assert.deepEqual(scene.seen, []);
});

test('TableLife.update esegue i timer programmati in ordine senza errori', () => {
  const scene = fakeScene();
  const life = new TableLife(scene);
  const log = [];
  life.after(0.2, () => log.push('a'));
  life.after(0.5, () => log.push('b'));
  life.update(0.25);
  assert.deepEqual(log, ['a']);
  life.update(0.3);
  assert.deepEqual(log, ['a', 'b']);
});
