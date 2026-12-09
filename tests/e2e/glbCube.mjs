// Builds a small GLB in memory for the 3D model suite: a coloured cube with
// one looping animation (a turn about Y) named "Spin". Written by hand so the
// tests need no third-party model file.
export function cubeGlb() {
  const faces = [
    { n: [1, 0, 0], u: [0, 0, -1], v: [0, 1, 0] }, { n: [-1, 0, 0], u: [0, 0, 1], v: [0, 1, 0] },
    { n: [0, 1, 0], u: [1, 0, 0], v: [0, 0, -1] }, { n: [0, -1, 0], u: [1, 0, 0], v: [0, 0, 1] },
    { n: [0, 0, 1], u: [1, 0, 0], v: [0, 1, 0] }, { n: [0, 0, -1], u: [-1, 0, 0], v: [0, 1, 0] }
  ];
  const pos = []; const nor = []; const idx = [];
  faces.forEach((f, i) => {
    for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      for (let k = 0; k < 3; k++) pos.push(f.n[k] + a * f.u[k] + b * f.v[k]);
      nor.push(...f.n);
    }
    const o = i * 4;
    idx.push(o, o + 1, o + 2, o, o + 2, o + 3);
  });
  const times = [0, 1, 2];
  const rots = [0, 0, 0, 1, 0, 1, 0, 0, 0, 0, 0, -1]; // 0, 180, 360 degrees about Y
  const f32 = (a) => Buffer.from(new Float32Array(a).buffer);
  const u16 = (a) => Buffer.from(new Uint16Array(a).buffer);
  const parts = [f32(pos), f32(nor), u16(idx), f32(times), f32(rots)];
  const views = []; let off = 0;
  const chunks = [];
  for (const p of parts) {
    views.push({ buffer: 0, byteOffset: off, byteLength: p.length });
    chunks.push(p);
    const pad = (4 - (p.length % 4)) % 4;
    if (pad) chunks.push(Buffer.alloc(pad));
    off += p.length + pad;
  }
  const bin = Buffer.concat(chunks);
  const gltf = {
    asset: { version: '2.0', generator: 'midline-test' },
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes: [{ mesh: 0, name: 'Cube' }],
    meshes: [{ primitives: [{ attributes: { POSITION: 0, NORMAL: 1 }, indices: 2, material: 0 }] }],
    materials: [{ pbrMetallicRoughness: { baseColorFactor: [0.85, 0.3, 0.2, 1], metallicFactor: 0, roughnessFactor: 0.6 } }],
    buffers: [{ byteLength: bin.length }],
    bufferViews: views,
    accessors: [
      { bufferView: 0, componentType: 5126, count: 24, type: 'VEC3', min: [-1, -1, -1], max: [1, 1, 1] },
      { bufferView: 1, componentType: 5126, count: 24, type: 'VEC3' },
      { bufferView: 2, componentType: 5123, count: 36, type: 'SCALAR' },
      { bufferView: 3, componentType: 5126, count: 3, type: 'SCALAR', min: [0], max: [2] },
      { bufferView: 4, componentType: 5126, count: 3, type: 'VEC4' }
    ],
    animations: [{ name: 'Spin', samplers: [{ input: 3, output: 4, interpolation: 'LINEAR' }], channels: [{ sampler: 0, target: { node: 0, path: 'rotation' } }] }]
  };
  let json = Buffer.from(JSON.stringify(gltf));
  const jpad = (4 - (json.length % 4)) % 4;
  json = Buffer.concat([json, Buffer.alloc(jpad, 0x20)]);
  const header = Buffer.alloc(12);
  header.writeUInt32LE(0x46546c67, 0); header.writeUInt32LE(2, 4);
  header.writeUInt32LE(12 + 8 + json.length + 8 + bin.length, 8);
  const jh = Buffer.alloc(8); jh.writeUInt32LE(json.length, 0); jh.writeUInt32LE(0x4e4f534a, 4);
  const bh = Buffer.alloc(8); bh.writeUInt32LE(bin.length, 0); bh.writeUInt32LE(0x004e4942, 4);
  return Buffer.concat([header, jh, json, bh, bin]);
}

export const cubeDataUrl = () => `data:model/gltf-binary;base64,${cubeGlb().toString('base64')}`;
