import test from 'node:test';
import assert from 'node:assert/strict';
import { access, readFile } from 'node:fs/promises';
import { Group, Mesh, BoxGeometry, MeshBasicMaterial, Texture } from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { CHARACTERS } from '../shared/constants.js';
import { CharacterAvatar } from '../client/src/characterBuilder.js';
import { share, removeMeshTree } from '../client/src/meshResources.js';

test('Blender exports load and include the nodes used by character animations', async () => {
  const loader = new GLTFLoader();
  // Node non decodifica immagini: qui contano nodi e geometrie, le texture restano segnaposto.
  loader.register(() => ({ name: 'TEXTURE_PLACEHOLDER', loadTexture: async () => new Texture() }));
  const characters = CHARACTERS.map(character => character.id);
  const extras = ['gufo', 'ariete', 'coccodrillo'];
  const props = ['revolver', 'whiskey_glass', 'whiskey_bottle', 'ashtray', 'cage_lamp', 'pianoforte', 'contrabbasso', 'microfono'];
  for (const name of [...characters, ...extras, ...props]) {
    await access(new URL(`../blender/sources/${name}.blend`, import.meta.url));
    const data = await readFile(new URL(`../client/public/models/${name}.glb`, import.meta.url));
    const bytes = data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength);
    const { scene } = await loader.parseAsync(bytes, '');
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
  assert.equal(avatar.revolver.group.visible, false);
  assert.equal(avatar.tableRevolver.group.visible, true);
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
