// Cloned GLBs and all decks share GPU resources. Textures live in the scene caches.
const shared = new WeakSet();

export function share(resource) {
  shared.add(resource);
  return resource;
}

export function removeMeshTree(root) {
  const owned = new Set();
  root.traverse(node => {
    if (node.isMesh) owned.add(node.geometry);
    if (Array.isArray(node.material)) node.material.forEach(material => owned.add(material));
    else if (node.material) owned.add(node.material);
  });
  root.removeFromParent();
  for (const resource of owned) {
    if (!shared.has(resource)) resource.dispose();
  }
}
