/* XLSX uses ZIP32. Only fixed internal entry names are supported here. */
const encoder = new TextEncoder();
const crcTable = Uint32Array.from({length:256}, (_, initial) => {
  let checksum = initial;
  for (let bit=0;bit<8;bit++) checksum = checksum & 1 ? (checksum >>> 1) ^ 0xedb88320 : checksum >>> 1;
  return checksum;
});

function crc32(bytes) {
  let checksum = 0xffffffff;
  for (const byte of bytes) checksum = (checksum >>> 8) ^ crcTable[(checksum ^ byte) & 255];
  return (checksum ^ 0xffffffff) >>> 0;
}

async function encodePart(bytes) {
  if (typeof CompressionStream !== 'function') return {data:bytes, method:0};
  let compressor;
  try { compressor = new CompressionStream('deflate-raw'); }
  catch { return {data:bytes, method:0}; } // Older WebKit supports only wrapped deflate.
  const stream = new Blob([bytes]).stream().pipeThrough(compressor);
  const data = new Uint8Array(await new Response(stream).arrayBuffer());
  return data.length < bytes.length ? {data, method:8} : {data:bytes, method:0};
}

function sizedHeader(length) {
  const bytes = new Uint8Array(length);
  return { bytes, view:new DataView(bytes.buffer) };
}

export async function packExcelZip(entries) {
  const parts = [], central = [];
  let offset = 0, centralSize = 0;
  for (const [path, xml] of entries) {
    const name = encoder.encode(path), raw = encoder.encode(xml);
    const {data,method} = await encodePart(raw);
    const checksum = crc32(raw);
    const {bytes:local,view:l} = sizedHeader(30);
    l.setUint32(0,0x04034b50,true);
    l.setUint16(4,20,true);
    l.setUint16(6,0x0800,true);
    l.setUint16(8,method,true);
    l.setUint16(12,33,true); // DOS date 1980-01-01.
    l.setUint32(14,checksum,true);
    l.setUint32(18,data.length,true);
    l.setUint32(22,raw.length,true);
    l.setUint16(26,name.length,true);
    const {bytes:directory,view:d} = sizedHeader(46);
    d.setUint32(0,0x02014b50,true);
    d.setUint16(4,20,true);
    d.setUint16(6,20,true);
    d.setUint16(8,0x0800,true);
    d.setUint16(10,method,true);
    d.setUint16(14,33,true);
    d.setUint32(16,checksum,true);
    d.setUint32(20,data.length,true);
    d.setUint32(24,raw.length,true);
    d.setUint16(28,name.length,true);
    d.setUint32(42,offset,true);
    parts.push(local,name,data);
    central.push(directory,name);
    offset += local.length+name.length+data.length;
    centralSize += directory.length+name.length;
  }
  if (offset + centralSize + 22 > 0xffffffff || central.length/2 > 65535) throw Error('Книга превысила размер архива Excel');
  const {bytes:end,view:e} = sizedHeader(22);
  e.setUint32(0,0x06054b50,true);
  e.setUint16(8,central.length/2,true);
  e.setUint16(10,central.length/2,true);
  e.setUint32(12,centralSize,true);
  e.setUint32(16,offset,true);
  return new Uint8Array(await new Blob([...parts,...central,end]).arrayBuffer());
}
