const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { dataDir } = require('./config');

/**
 * Minimal persistent document store. Each store is one JSON file holding
 * named collections (arrays of objects with a string `id`).
 * Good enough for a demo system and keeps the project free of native DB drivers.
 */
class JsonStore {
  /**
   * @param {object} [options]
   * @param {boolean} [options.shared] set when several processes use the same file
   *   (e.g. two Delivery Service instances); changes made by the others are re-read.
   */
  constructor(fileName, seed = {}, { shared = false } = {}) {
    this.file = path.join(dataDir, fileName);
    this.shared = shared;
    fs.mkdirSync(dataDir, { recursive: true });
    if (fs.existsSync(this.file)) {
      this.load();
    } else {
      this.data = typeof seed === 'function' ? seed() : seed;
      this.save();
    }
  }

  load() {
    this.data = JSON.parse(fs.readFileSync(this.file, 'utf8'));
    this.mtimeMs = fs.statSync(this.file).mtimeMs;
  }

  reloadIfChanged() {
    if (!this.shared || !fs.existsSync(this.file)) return;
    if (fs.statSync(this.file).mtimeMs !== this.mtimeMs) this.load();
  }

  save() {
    const tmp = `${this.file}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(this.data, null, 2));
    fs.renameSync(tmp, this.file);
    this.mtimeMs = fs.statSync(this.file).mtimeMs;
  }

  /**
   * Creates a collection with seed data the first time a feature runs.
   * Lets every feature own its sample data instead of one shared seed file.
   * Returns true when the collection was created (i.e. seeded) by this call.
   */
  ensureCollection(name, seedFn) {
    if (Array.isArray(this.data[name])) return false;
    const now = new Date().toISOString();
    const docs = typeof seedFn === 'function' ? seedFn() : [];
    this.data[name] = docs.map((doc) => ({ createdAt: now, updatedAt: now, ...doc }));
    this.save();
    return true;
  }

  collection(name) {
    this.reloadIfChanged();
    if (!this.data[name]) this.data[name] = [];
    return this.data[name];
  }

  all(name) {
    return [...this.collection(name)];
  }

  find(name, predicate) {
    return this.collection(name).filter(predicate);
  }

  findOne(name, predicate) {
    return this.collection(name).find(predicate) || null;
  }

  get(name, id) {
    return this.findOne(name, (doc) => doc.id === id);
  }

  insert(name, doc, idPrefix = '') {
    const now = new Date().toISOString();
    const record = { id: doc.id || JsonStore.newId(idPrefix), ...doc, createdAt: now, updatedAt: now };
    this.collection(name).push(record);
    this.save();
    return record;
  }

  update(name, id, changes) {
    const doc = this.get(name, id);
    if (!doc) return null;
    Object.assign(doc, changes, { id, updatedAt: new Date().toISOString() });
    this.save();
    return doc;
  }

  remove(name, id) {
    const list = this.collection(name);
    const index = list.findIndex((doc) => doc.id === id);
    if (index === -1) return false;
    list.splice(index, 1);
    this.save();
    return true;
  }

  static newId(prefix = '') {
    return prefix + crypto.randomBytes(6).toString('hex');
  }
}

module.exports = JsonStore;
