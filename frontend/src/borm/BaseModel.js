// Base class for all FirstGear domain models.
// Keeps foreign-key fields as raw ID strings and hydrates related models into `this.expanded`.

import { BormNotFoundError, BormValidationError } from './errors.js';

let activeAdapter = null;

function isFormData(value) {
  return typeof FormData !== 'undefined' && value instanceof FormData;
}

function isEmptyRequired(value) {
  return value === undefined || value === null || value === '' || (Array.isArray(value) && value.length === 0);
}

function resolveModel(entry) {
  if (!entry) return null;
  // Support lazy thunks (() => Model) so circular model relations don't break module loading.
  if (typeof entry === 'function' && !(entry.prototype instanceof BaseModel)) {
    return entry();
  }
  return entry;
}

function validateFieldValue(key, value, spec) {
  if (value === undefined) return null;
  if (value === null || value === '') {
    return spec.required ? 'This field is required.' : null;
  }

  if (spec.type === 'select') {
    const allowed = spec.values || [];
    if (spec.multiple) {
      if (!Array.isArray(value)) return 'Expected an array of allowed values.';
      for (const item of value) {
        if (!allowed.includes(item)) return `Invalid value "${item}".`;
      }
      return null;
    }
    if (!allowed.includes(value)) return `Invalid value "${value}".`;
    return null;
  }

  if (spec.type === 'number') {
    if (typeof value !== 'number' || !Number.isFinite(value)) return 'Expected a valid number.';
    return null;
  }

  if (spec.type === 'bool') {
    if (typeof value !== 'boolean') return 'Expected a boolean.';
    return null;
  }

  if (spec.type === 'date') {
    if (value instanceof Date) {
      return Number.isNaN(value.getTime()) ? 'Expected a valid date.' : null;
    }
    if (typeof value !== 'string') return 'Expected a date string or Date object.';
    const parsed = new Date(value.replace(' ', 'T'));
    return Number.isNaN(parsed.getTime()) ? 'Expected a valid date.' : null;
  }

  return null;
}

function validatePayload(ModelClass, data, { isCreate }) {
  if (isFormData(data)) return;
  if (!data || typeof data !== 'object') {
    throw new BormValidationError('Payload must be an object or FormData.');
  }

  const fields = ModelClass.fields || {};
  const extraWriteFields = ModelClass.extraWriteFields || {};
  const fieldErrors = {};

  for (const key of Object.keys(data)) {
    const spec = fields[key] || extraWriteFields[key];
    if (!spec) {
      fieldErrors[key] = `Unknown field "${key}" on ${ModelClass.collectionName}.`;
      continue;
    }
    const err = validateFieldValue(key, data[key], spec);
    if (err) fieldErrors[key] = err;
  }

  if (isCreate) {
    for (const [key, spec] of Object.entries(fields)) {
      if (spec.required && isEmptyRequired(data[key])) {
        fieldErrors[key] = 'This field is required.';
      }
    }
  }

  if (Object.keys(fieldErrors).length > 0) {
    throw new BormValidationError('Validation failed.', { fieldErrors });
  }
}

export class BaseModel {
  static collectionName = '';
  static fields = {};
  // Write-only keys accepted by special collections (e.g. auth passwords on User)
  // without exposing them on hydrated instances or toJSON().
  static extraWriteFields = {};
  static relations = {};

  static setAdapter(adapter) {
    activeAdapter = adapter;
  }

  static getAdapter() {
    if (!activeAdapter) {
      throw new Error('BORM adapter is not configured. Call BaseModel.setAdapter(adapter) first.');
    }
    return activeAdapter;
  }

  static hydrate(raw) {
    if (!raw) return null;
    return new this(raw);
  }

  constructor(raw = {}) {
    const schemaFields = this.constructor.fields || {};
    const relations = this.constructor.relations || {};

    this.id = raw.id ?? null;
    this.created = raw.created ?? null;
    this.updated = raw.updated ?? null;

    for (const key of Object.keys(schemaFields)) {
      if (key in raw) {
        this[key] = raw[key];
      }
    }

    const hydratedExpanded = {};
    const rawExpanded = raw._expanded && typeof raw._expanded === 'object' ? raw._expanded : {};
    for (const [relKey, relRaw] of Object.entries(rawExpanded)) {
      const TargetModel = resolveModel(relations[relKey]);
      if (Array.isArray(relRaw)) {
        hydratedExpanded[relKey] = relRaw.map((item) => (TargetModel ? TargetModel.hydrate(item) : item));
      } else if (relRaw && typeof relRaw === 'object') {
        hydratedExpanded[relKey] = TargetModel ? TargetModel.hydrate(relRaw) : relRaw;
      }
    }
    this.expanded = hydratedExpanded;
  }

  // Walks a dotted relation path like "instructor.user" and returns the hydrated model(s) or null.
  getExpanded(path) {
    if (!path) return null;
    const segments = String(path).split('.');
    let current = this;

    for (const segment of segments) {
      if (current === null || current === undefined) return null;
      if (Array.isArray(current)) return null;
      const next = current.expanded ? current.expanded[segment] : undefined;
      if (next === undefined) return null;
      current = next;
    }
    return current ?? null;
  }

  // Plain object of schema fields + id/created/updated (FK fields stay as IDs).
  toJSON({ includeExpanded = false } = {}) {
    const out = {
      id: this.id,
      created: this.created,
      updated: this.updated,
    };
    for (const key of Object.keys(this.constructor.fields || {})) {
      if (this[key] !== undefined) {
        out[key] = this[key];
      }
    }
    if (includeExpanded) {
      const expandedOut = {};
      for (const [relKey, relVal] of Object.entries(this.expanded || {})) {
        if (Array.isArray(relVal)) {
          expandedOut[relKey] = relVal.map((item) =>
            item && typeof item.toJSON === 'function' ? item.toJSON({ includeExpanded: true }) : item,
          );
        } else if (relVal && typeof relVal.toJSON === 'function') {
          expandedOut[relKey] = relVal.toJSON({ includeExpanded: true });
        } else {
          expandedOut[relKey] = relVal;
        }
      }
      out.expanded = expandedOut;
    }
    return out;
  }

  async save(options = {}) {
    const data = {};
    for (const key of Object.keys(this.constructor.fields || {})) {
      if (this[key] !== undefined) data[key] = this[key];
    }
    const saved = this.id
      ? await this.constructor.update(this.id, data, options)
      : await this.constructor.create(data, options);
    Object.assign(this, saved);
    return this;
  }

  async remove() {
    if (!this.id) throw new Error('Cannot remove a record without an id.');
    return this.constructor.delete(this.id);
  }

  // ---------- static CRUD ----------

  static async create(data, options = {}) {
    validatePayload(this, data, { isCreate: true });
    const raw = await this.getAdapter().create(this.collectionName, data, options);
    return this.hydrate(raw);
  }

  static async findById(id, options = {}) {
    try {
      const raw = await this.getAdapter().getOne(this.collectionName, id, options);
      return this.hydrate(raw);
    } catch (err) {
      if (err instanceof BormNotFoundError) return null;
      throw err;
    }
  }

  static async findFirst(query = {}) {
    const raw = await this.getAdapter().getFirst(this.collectionName, query);
    return this.hydrate(raw);
  }

  static async findMany(query = {}) {
    const res = await this.getAdapter().getList(this.collectionName, query);
    return {
      ...res,
      items: res.items.map((raw) => this.hydrate(raw)),
    };
  }

  static async findAll(query = {}) {
    const items = await this.getAdapter().getFullList(this.collectionName, query);
    return items.map((raw) => this.hydrate(raw));
  }

  static async update(id, data, options = {}) {
    validatePayload(this, data, { isCreate: false });
    const raw = await this.getAdapter().update(this.collectionName, id, data, options);
    return this.hydrate(raw);
  }

  static async delete(id) {
    return this.getAdapter().delete(this.collectionName, id);
  }

  // Accepts either a file field name (e.g. 'photo') or a raw filename string (e.g. profile.photo).
  static fileUrl(record, fieldOrFilename, options = {}) {
    if (!record || !fieldOrFilename) return '';
    const spec = this.fields?.[fieldOrFilename];
    const filename = spec?.type === 'file' ? record[fieldOrFilename] : fieldOrFilename;
    if (!filename) return '';
    return this.getAdapter().getFileUrl(this.collectionName, record.id, filename, options);
  }
}
