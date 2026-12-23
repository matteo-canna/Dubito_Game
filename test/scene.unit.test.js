import test from 'node:test';
import assert from 'node:assert/strict';
import { access, readFile } from 'node:fs/promises';
import { Group, Mesh, BoxGeometry, MeshBasicMaterial, Texture, Vector3, Quaternion } from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { CHARACTERS } from '../shared/constants.js';
import { CharacterAvatar, SPECIES_RIG } from '../client/src/characterBuilder.js';
import { share, removeMeshTree } from '../client/src/meshResources.js';
import { Arm, aim } from '../client/src/rig.js';
import { LENGTH } from '../client/src/avatarMotion.js';
import { bendRail } from '../client/src/table.js';
import { getSeatPositions, getTableMetrics } from '../shared/constants.js';

// In Node non c'è un canvas: le texture disegnate a mano restano vuote.
const pen = new Proxy({}, { get: (_, key) => (/Gradient/.test(key) ? () => ({ addColorStop() {} }) : () => pen), set: () => true });
globalThis.document ??= { createElement: () => ({ getContext: () => pen }) };

const loader = new GLTFLoader();
// Node non decodifica immagini: qui contano nodi e geometrie, le texture restano segnaposto.
loader.register(() => ({ name: 'TEXTURE_PLACEHOLDER', loadTexture: async () => new Texture() }));

async function loadModel(name) {
  const data = await readFile(new URL(`../client/public/models/${name}.glb`, import.meta.url));
  return (await loader.parseAsync(data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength), '')).scene;
}

const play = (avatar, seconds, each) => {
  for (let frame = 0; frame < seconds * 60; frame++) {
    avatar.update(1 / 60, frame / 60);
    each?.(frame / 60);
  }
};

test('Blender exports load and include the nodes used by character animations', async () => {
  const characters = CHARACTERS.map(character => character.id);
  const extras = ['gufo', 'ariete', 'coccodrillo'];
  const props = ['revolver', 'whiskey_glass', 'whiskey_bottle', 'ashtray', 'cage_lamp', 'pianoforte', 'contrabbasso', 'microfono', 'table_rail', 'table_base', 'dice_cup'];
  for (const name of [...characters, ...extras, ...props]) {
    await access(new URL(`../blender/sources/${name}.blend`, import.meta.url));
    const scene = await loadModel(name);
    assert.ok(scene.getObjectByProperty('isMesh', true), name);
    if (!props.includes(name)) {
      const nodes = ['TorsoMesh', 'HeadMesh', 'LeftArmMesh', 'RightArmMesh'];
      if (characters.includes(name)) nodes.push('JawMesh', 'LegsMesh');
      for (const node of nodes) {
        assert.ok(scene.getObjectByName(node), `${name} must include ${node}`);
      }
    }
  }
});

test('An elimination plays once even when the server already marked the avatar dead', () => {
  const avatar = new CharacterAvatar('foxy', 'Test');
  const results = [];
  avatar.setAlive(false);
  avatar.triggerRoulette(true, fired => results.push(fired));
  for (let frame = 0; frame < 270; frame++) avatar.update(1 / 60, frame / 60);
  assert.deepEqual(results, [true]);
  assert.equal(avatar.rouletteAnim, null);
  avatar.setAlive(true);
  for (let frame = 0; frame < 150; frame++) avatar.update(1 / 60, frame / 60);
  assert.deepEqual(results, [true]);
  assert.equal(avatar.alive, true);
  assert.equal(avatar.revolver.group.parent, avatar.root, 'the revolver is back on the table');
});

test('The arm skeleton reaches its targets and every skin weight is valid', async () => {
  for (const { id } of CHARACTERS) {
    const model = await loadModel(id);
    for (const [node, side] of [['LeftArmMesh', -1], ['RightArmMesh', 1]]) {
      const pivot = new Group();
      pivot.add(model.getObjectByName(node));
      const arm = new Arm(pivot, side, SPECIES_RIG[id].hand);
      pivot.traverse((mesh) => {
        if (!mesh.isSkinnedMesh) return;
        const w = mesh.geometry.attributes.skinWeight;
        for (let i = 0; i < w.count; i++) {
          const sum = w.getX(i) + w.getY(i) + w.getZ(i) + w.getW(i);
          assert.ok(Math.abs(sum - 1) < 1e-4, `${id} ${node}: weight ${sum}`);
        }
      });
      for (const target of [[0.1 * side, -0.2, 0.4], [-0.2 * side, 0.1, 0.35], [0.3 * side, 0.2, 0.2]]) {
        const rotation = aim([0, 0.2, 1], [0, -1, 0.2]);
        arm.reach(new Vector3(...target), rotation, new Vector3(side, -1, 0));
        pivot.updateMatrixWorld(true);
        const palm = arm.palm.clone().applyMatrix4(arm.wrist.matrixWorld);
        assert.ok(palm.distanceTo(new Vector3(...target)) < 0.002, `${id} ${node}: ${palm.toArray()}`);
        assert.ok(Math.abs(arm.wrist.getWorldQuaternion(new Quaternion()).dot(rotation)) > 0.9999);
      }
    }
  }
});

test('Every gesture ends, keeps the skeleton finite and puts the props back', () => {
  for (const self of [false, true]) {
    const avatar = new CharacterAvatar('velvet', 'Test');
    avatar.setSelf(self);
    for (const name of Object.keys(LENGTH)) {
      avatar.motion.play(name, { count: 2, target: new Vector3(0, 0.8, 1) });
      play(avatar, LENGTH[name] + 0.3, () => {
        for (const arm of [avatar.leftArm, avatar.rightArm]) {
          assert.ok(Number.isFinite(arm.wrist.quaternion.w + arm.elbow.quaternion.x + arm.shoulder.quaternion.y), `${name} breaks the arm`);
        }
      });
      assert.notEqual(avatar.motion.clip?.name, name, `${name} never ends`);
      for (const obj of [avatar.revolver.group, avatar.glass]) assert.equal(obj.parent, avatar.root, `${name} keeps a prop in hand`);
    }
    avatar.dispose();
  }
});

test('A gesture that interrupts another leaves the cards where they belong', () => {
  const avatar = new CharacterAvatar('velvet', 'Test');
  avatar.setGameMode?.('DECK');
  avatar.setCardCount(5);
  avatar.triggerDeal(1);
  play(avatar, 0.5);
  let thrown = 0;
  avatar.setCardCount(3);
  avatar.triggerCardThrow(2, () => thrown++);
  play(avatar, 0.05);
  assert.equal(avatar.cardFan.children.length, 1, 'the hand stays visible when the deal is cut short');
  avatar.act('accuse', { dir: [0, 0, 1] });
  assert.equal(thrown, 1, 'cards of an interrupted throw still reach the pile');
  play(avatar, 3);
  assert.equal(avatar.fanCount, 3);
  assert.equal(thrown, 1);
  avatar.dispose();
});

test('A shot is heard only when the revolver is at the head', () => {
  const avatar = new CharacterAvatar('bristle', 'Test');
  let at = null;
  let held = false;
  avatar.triggerRoulette(true, () => { at = true; held = avatar.revolver.group.parent !== avatar.root; });
  play(avatar, 5);
  assert.equal(at, true);
  assert.equal(held, true);
});

test('The rail closes the circle and players sit at the same distance from any table', () => {
  const module = new BoxGeometry(0.654, 0.05, 0.1, 12, 1, 1).translate(0, 0, 0.05);
  for (let seats = 2; seats <= 12; seats++) {
    const { tableScale, avatarScale } = getTableMetrics(seats);
    const radius = 1.14 * tableScale;
    const rail = bendRail(module, radius, Math.round((2 * Math.PI * (radius + 0.08)) / 0.654));
    rail.computeBoundingBox();
    assert.ok(Math.abs(rail.boundingBox.max.x - radius - 0.1) < 0.01);
    assert.ok(Math.abs(rail.boundingBox.min.z + radius + 0.1) < 0.01);
    for (const seat of getSeatPositions(seats)) {
      assert.ok(Math.abs((Math.hypot(seat.x, seat.z) - radius) / avatarScale - 0.58) < 0.01);
    }
  }
});

test('Starting another round cancels pending effects', () => {
  const avatar = new CharacterAvatar('toar', 'Test');
  avatar.triggerRoulette(false, () => assert.fail('obsolete callback'));
  avatar.resetActions();
  for (let frame = 0; frame < 200; frame++) avatar.update(1 / 60, frame / 60);
  assert.equal(avatar.rouletteAnim, null);
});

test('Removing meshes frees each owned resource once and preserves shared resources', () => {
  const root = new Group();
  const geometry = share(new BoxGeometry());
  const back = share(new MeshBasicMaterial());
  const face = new MeshBasicMaterial();
  let disposed = 0;
  face.addEventListener('dispose', () => disposed++);
  for (const resource of [geometry, back]) {
    resource.addEventListener('dispose', () => assert.fail('shared resource disposed'));
  }
  const mesh = new Mesh(geometry, [back, face, back, face]);
  root.add(mesh);
  removeMeshTree(mesh);
  assert.equal(root.children.length, 0);
  assert.equal(disposed, 1);
});
