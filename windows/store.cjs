const fs = require('node:fs');
const path = require('node:path');
const { randomUUID } = require('node:crypto');

const schemaVersion = 9;
const planLimit = 5_000_000;

function readText(file, limit) {
  let descriptor;
  try {
    descriptor = fs.openSync(file, 'r');
  } catch (error) {
    if (error.code === 'ENOENT') return null;
    throw error;
  }
  try {
    const stat = fs.fstatSync(descriptor);
    if (!stat.isFile() || stat.size > limit) throw new Error('Размер файла превышает допустимый или указан не файл.');
    const buffer = Buffer.alloc(limit + 1);
    let read = 0;
    while (read <= limit) {
      const count = fs.readSync(descriptor, buffer, read, buffer.length - read, null);
      if (count === 0) break;
      read += count;
    }
    if (read > limit) throw new Error('Размер файла превышает допустимый.');
    return new TextDecoder('utf-8', { fatal: true }).decode(buffer.subarray(0, read));
  } finally {
    fs.closeSync(descriptor);
  }
}

function atomicWrite(file, bytes) {
  const temporary = path.join(path.dirname(file), `.${randomUUID()}.tmp`);
  try {
    fs.writeFileSync(temporary, bytes, { flag: 'wx', mode: 0o600, flush: true });
    fs.renameSync(temporary, file);
  } finally {
    fs.rmSync(temporary, { force: true });
  }
}

class PlanStore {
  constructor(directory) {
    fs.mkdirSync(directory, { recursive: true, mode: 0o700 });
    this.directory = directory;
    this.file = path.join(directory, `roadmaps-v${schemaVersion}.json`);
  }

  load() {
    const raw = readText(this.file, planLimit);
    if (raw !== null) return { raw, legacy: false };
    for (let version = schemaVersion - 1; version >= 1; version--) {
      const file = path.join(this.directory, `roadmaps-v${version}.json`);
      const previous = readText(file, planLimit);
      if (previous !== null) {
        this.legacy = { file, previous };
        return { raw: previous, legacy: true, version };
      }
    }
    return { raw: null, legacy: false };
  }

  save(text, expected) {
    if (typeof text !== 'string' || Buffer.byteLength(text) > planLimit) throw new Error('Файл плана больше 5 МБ либо повреждён.');
    const parsed = JSON.parse(text);
    if (parsed?.schemaVersion !== schemaVersion || !Array.isArray(parsed.roadmaps)) throw new Error('Некорректный формат плана.');
    const current = readText(this.file, planLimit);
    if (current === text) return;
    if (current !== expected || (this.legacy && current === null && readText(this.legacy.file, planLimit) !== this.legacy.previous)) {
      throw new Error('Файл планов изменился. Экспортируйте изменения и откройте RM X заново.');
    }
    if (current !== null) atomicWrite(path.join(this.directory, `roadmaps-v${schemaVersion}.previous.json`), current);
    atomicWrite(this.file, text);
    this.legacy = null;
  }
}

module.exports = { PlanStore, readText, atomicWrite, planLimit };
