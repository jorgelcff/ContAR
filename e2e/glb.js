/** A .glb worth compressing: a grid with plain float vertices, about 0.6 MB. */
function gridGlb(side = 130, name = 'Grid') {
  const count = side * side;
  const positions = new Float32Array(count * 3);
  const normals = new Float32Array(count * 3);
  for (let i = 0; i < count; i += 1) {
    const x = (i % side) / (side - 1);
    const y = Math.floor(i / side) / (side - 1);
    positions.set([x - 0.5, y * 1.7, Math.sin(x * 9) * 0.05], i * 3);
    normals.set([0, 0, 1], i * 3);
  }
  const indices = [];
  for (let y = 0; y < side - 1; y += 1) {
    for (let x = 0; x < side - 1; x += 1) {
      const a = y * side + x;
      indices.push(a, a + 1, a + side, a + 1, a + side + 1, a + side);
    }
  }
  const index = new Uint16Array(indices);
  const bin = Buffer.concat([positions, normals, index].map((a) => Buffer.from(a.buffer)));
  const views = [positions, normals, index].reduce((list, a) => {
    const last = list[list.length - 1];
    return [...list, { buffer: 0, byteOffset: last ? last.byteOffset + last.byteLength : 0, byteLength: a.byteLength }];
  }, []);
  const json = Buffer.from(JSON.stringify({
    asset: { version: '2.0' }, scene: 0, scenes: [{ nodes: [0] }], nodes: [{ mesh: 0, name }],
    meshes: [{ primitives: [{ attributes: { POSITION: 0, NORMAL: 1 }, indices: 2 }] }],
    accessors: [
      { bufferView: 0, componentType: 5126, count, type: 'VEC3', min: [-0.5, 0, -0.05], max: [0.5, 1.7, 0.05] },
      { bufferView: 1, componentType: 5126, count, type: 'VEC3' },
      { bufferView: 2, componentType: 5123, count: index.length, type: 'SCALAR' },
    ],
    bufferViews: views, buffers: [{ byteLength: bin.length }],
  }));
  const pad = (b, fill) => Buffer.concat([b, Buffer.alloc((4 - (b.length % 4)) % 4, fill)]);
  const chunk = (type, b) => {
    const head = Buffer.alloc(8);
    head.writeUInt32LE(b.length, 0);
    head.writeUInt32LE(type, 4);
    return Buffer.concat([head, b]);
  };
  const body = Buffer.concat([chunk(0x4e4f534a, pad(json, 0x20)), chunk(0x004e4942, pad(bin, 0))]);
  const head = Buffer.alloc(12);
  head.writeUInt32LE(0x46546c67, 0);
  head.writeUInt32LE(2, 4);
  head.writeUInt32LE(12 + body.length, 8);
  return Buffer.concat([head, body]);
}

module.exports = { gridGlb };
