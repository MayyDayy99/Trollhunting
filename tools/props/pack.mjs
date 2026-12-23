// Packs the geometry of game-ready GLB files (EXT_meshopt_compression), so that the game downloads faster.
// Usage: node pack.mjs file.glb [more.glb ...]      (rewrites the files in place, safe to run again)
//
// What is rounded, and to what: positions of quantized models to 13 bits (a 30 m wide cave mouth: 4 mm, a 3 m well:
// 0.4 mm), normals to 8 bits, float data of the rigged hand and the ice spikes far below what a pixel shows.
// Textures are not touched. The game decodes with the meshopt decoder that ships with three.js (src/three-setup.js).
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS, EXTMeshoptCompression } from '@gltf-transform/extensions';
import { reorder } from '@gltf-transform/functions';
import { MeshoptEncoder, MeshoptDecoder } from 'meshoptimizer';

const TOP = 32767, FULL = 2 ** 12 - 1;   // int16 positions: sign + 12 bits
const FLOAT = 5126, SHORT = 5122;

export async function packIO() {
  await MeshoptEncoder.ready; await MeshoptDecoder.ready;
  return new NodeIO().registerExtensions(ALL_EXTENSIONS)
    .registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder });
}

const round = (accessor, step) => accessor.setArray(Float32Array.from(accessor.getArray(), v => Math.round(v / step) * step));

// `doc` is changed; writing it with packIO() produces the packed file
export async function pack(doc) {
  const root = doc.getRoot(), scaled = new Set(), seen = new Set(); let rounded = false;
  for (const node of root.listNodes()) {
    const mesh = node.getMesh(); if (!mesh) continue;
    for (const prim of mesh.listPrimitives()) {
      const pos = prim.getAttribute('POSITION');
      if (pos.getComponentType() === SHORT && pos.getNormalized()) {
        // the quantizer repeats the leading bits in the unused low ones, which does not compress: store plain small integers, the node scale makes up for it
        const src = pos.getArray();
        if (!scaled.has(pos) && src.some(v => Math.abs(v) > FULL + 1)) { pos.setArray(Int16Array.from(src, v => Math.round(v / TOP * FULL))); scaled.add(pos); }
      } else if (pos.getComponentType() === FLOAT && !seen.has(prim)) {
        seen.add(prim); rounded = true;
        const size = Math.max(...pos.getMax([]).map((v, i) => v - pos.getMin([])[i]));
        round(pos, 2 ** Math.ceil(Math.log2(size) - 15));
        if (prim.getAttribute('NORMAL')) round(prim.getAttribute('NORMAL'), 2 ** -9);
        if (prim.getAttribute('WEIGHTS_0')) round(prim.getAttribute('WEIGHTS_0'), 2 ** -11);
      }
    }
    if (mesh.listPrimitives().some(p => scaled.has(p.getAttribute('POSITION')))) node.setScale(node.getScale().map(v => v * TOP / FULL));
  }
  await doc.transform(reorder({ encoder: MeshoptEncoder, target: 'size' }));
  // float models are read by game code that expects floats: no filters there
  doc.createExtension(EXTMeshoptCompression).setRequired(true)
    .setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod[rounded ? 'QUANTIZE' : 'FILTER'] });
  return doc;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const io = await packIO();
  io.setLogger({ debug() {}, info() {}, warn: console.warn, error: console.error });
  for (const file of process.argv.slice(2)) {
    const before = fs.statSync(file).size, doc = await pack(await io.read(file));
    doc.setLogger({ debug() {}, info() {}, warn: console.warn, error: console.error });
    await io.write(file, doc);
    console.log(`${file}: ${(before / 1024).toFixed(0)} KB -> ${(fs.statSync(file).size / 1024).toFixed(0)} KB`);
  }
}
