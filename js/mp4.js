// Gira un MP4 cambiando solo su matriz de orientación: no se recomprime, así que no pierde calidad.
const read = async (blob, start, end) => new DataView(await blob.slice(start, end).arrayBuffer());
const typeAt = (view, at) => String.fromCharCode(...[4, 5, 6, 7].map((i) => view.getUint8(at + i)));

const findMovie = async (blob) => {
  let at = 0;
  while (at + 16 <= blob.size) {
    const head = await read(blob, at, at + 16);
    const short = head.getUint32(0);
    const size = short === 1 ? Number(head.getBigUint64(8)) : short || blob.size - at;
    if (typeAt(head, 0) === 'moov') return { start: at, end: at + size };
    if (size < 8) return null;
    at += size;
  }
  return null;
};

const children = (view, start, end) => {
  const boxes = [];
  let at = start;
  while (at + 8 <= end) {
    const size = view.getUint32(at);
    if (size < 8) break;
    boxes.push({ type: typeAt(view, at), start: at, end: at + size });
    at += size;
  }
  return boxes;
};

const ONE = 0x10000;
const matrices = (width, height) => ({
  0: [ONE, 0, 0, ONE, 0, 0],
  90: [0, ONE, -ONE, 0, height, 0],
  180: [-ONE, 0, 0, -ONE, width, height],
  270: [0, -ONE, ONE, 0, 0, width],
});

// degrees: 90, 180 o 270 en el sentido del reloj. Devuelve null si el archivo no se pudo leer.
export const rotateMp4 = async (blob, degrees) => {
  const movie = await findMovie(blob);
  if (!movie) return null;
  const view = await read(blob, movie.start, movie.end);
  const header = children(view, 8, view.byteLength)
    .filter((box) => box.type === 'trak')
    .flatMap((track) => children(view, track.start + 8, track.end).filter((box) => box.type === 'tkhd'))
    .find((box) => view.getUint32(box.end - 8) > 0); // la pista de audio tiene ancho 0
  if (!header) return null;

  const at = header.start + (view.getUint8(header.start + 8) === 1 ? 60 : 48);
  const [a, b] = [view.getInt32(at), view.getInt32(at + 4)];
  const current = (Math.round(Math.atan2(b, a) / (Math.PI / 2)) * 90 + 360) % 360;
  const [m0, m1, m2, m3, tx, ty] = matrices(view.getUint32(header.end - 8), view.getUint32(header.end - 4))[(current + degrees) % 360];
  [m0, m1, 0, m2, m3, 0, tx, ty, 0x40000000].forEach((value, i) => view.setInt32(at + i * 4, value));
  return new Blob([blob.slice(0, movie.start), view.buffer, blob.slice(movie.end)], { type: blob.type });
};
