// ONLY file in the repository permitted to import the PocketBase SDK.
// All records returned are normalized plain objects with SDK metadata stripped.

import PocketBase from 'pocketbase';
import { mapSdkError } from './errors.js';
import { compileQuery } from './query.js';

function isFormData(value) {
  return typeof FormData !== 'undefined' && value instanceof FormData;
}

// Recursively strip SDK metadata and rename `expand` -> `_expanded`.
export function normalizeRecord(raw) {
  if (raw === null || raw === undefined) return null;

  const out = {};
  for (const [key, value] of Object.entries(raw)) {
    if (key === 'collectionId' || key === 'collectionName' || key === 'expand') continue;
    out[key] = value;
  }

  const expanded = {};
  if (raw.expand && typeof raw.expand === 'object') {
    for (const [relKey, relValue] of Object.entries(raw.expand)) {
      if (Array.isArray(relValue)) {
        expanded[relKey] = relValue.map((item) => normalizeRecord(item));
      } else if (relValue && typeof relValue === 'object') {
        expanded[relKey] = normalizeRecord(relValue);
      }
    }
  }
  out._expanded = expanded;

  return out;
}

function buildQueryParams(compiled, client) {
  const opts = {};
  if (compiled.sort) opts.sort = compiled.sort;
  if (compiled.expand) opts.expand = compiled.expand;
  if (compiled.fields) opts.fields = compiled.fields;
  if (compiled.filter) {
    // Bind values via the SDK's escaping helper so user input never alters filter syntax.
    opts.filter = client.filter(compiled.filter.expression, compiled.filter.params);
  }
  return opts;
}

function buildSingleOpts(options = {}) {
  const compiled = compileQuery({ expand: options.expand, fields: options.fields });
  const opts = {};
  if (compiled.expand) opts.expand = compiled.expand;
  if (compiled.fields) opts.fields = compiled.fields;
  return opts;
}

export class PocketBaseAdapter {
  constructor({ url, client } = {}) {
    if (client) {
      this.client = client;
    } else {
      const baseUrl = url || import.meta.env?.VITE_PB_URL || 'http://127.0.0.1:8090';
      this.client = new PocketBase(baseUrl);
      // React StrictMode runs effects twice in dev; disable auto-cancellation once for all calls
      // instead of passing { requestKey: null } on every request.
      this.client.autoCancellation(false);
    }
  }

  async create(collection, data, options = {}) {
    try {
      const payload = isFormData(data) ? data : { ...data };
      const record = await this.client.collection(collection).create(payload, buildSingleOpts(options));
      return normalizeRecord(record);
    } catch (err) {
      throw mapSdkError(err);
    }
  }

  async getOne(collection, id, options = {}) {
    try {
      const record = await this.client.collection(collection).getOne(id, buildSingleOpts(options));
      return normalizeRecord(record);
    } catch (err) {
      throw mapSdkError(err);
    }
  }

  async getFirst(collection, query = {}) {
    const res = await this.getList(collection, { ...query, page: 1, perPage: 1 });
    return res.items[0] || null;
  }

  async getList(collection, query = {}) {
    try {
      const compiled = compileQuery(query);
      const opts = buildQueryParams(compiled, this.client);
      const res = await this.client.collection(collection).getList(compiled.page, compiled.perPage, opts);
      return {
        items: res.items.map((item) => normalizeRecord(item)),
        page: res.page,
        perPage: res.perPage,
        totalItems: res.totalItems,
        totalPages: res.totalPages,
      };
    } catch (err) {
      throw mapSdkError(err);
    }
  }

  async getFullList(collection, query = {}) {
    try {
      const compiled = compileQuery(query);
      const opts = buildQueryParams(compiled, this.client);
      const items = await this.client.collection(collection).getFullList(opts);
      return items.map((item) => normalizeRecord(item));
    } catch (err) {
      throw mapSdkError(err);
    }
  }

  async update(collection, id, data, options = {}) {
    try {
      const payload = isFormData(data) ? data : { ...data };
      const record = await this.client.collection(collection).update(id, payload, buildSingleOpts(options));
      return normalizeRecord(record);
    } catch (err) {
      throw mapSdkError(err);
    }
  }

  async delete(collection, id) {
    try {
      await this.client.collection(collection).delete(id);
      return true;
    } catch (err) {
      throw mapSdkError(err);
    }
  }

  getFileUrl(collection, recordId, filename, options = {}) {
    if (!filename) return '';
    const fileOpts = options.thumb ? { thumb: options.thumb } : undefined;
    return this.client.files.getURL({ id: recordId, collectionName: collection }, filename, fileOpts);
  }

  async request(path, { method = 'GET', query, body } = {}) {
    try {
      const opts = { method };
      if (query) opts.query = query;
      if (body !== undefined) opts.body = body;
      return await this.client.send(path, opts);
    } catch (err) {
      throw mapSdkError(err);
    }
  }

  // ---------- auth ----------

  async authWithPassword(collection, email, password) {
    try {
      const res = await this.client.collection(collection).authWithPassword(email, password);
      return normalizeRecord(res.record);
    } catch (err) {
      throw mapSdkError(err);
    }
  }

  async authRefresh(collection) {
    try {
      const res = await this.client.collection(collection).authRefresh();
      return normalizeRecord(res.record);
    } catch (err) {
      throw mapSdkError(err);
    }
  }

  clearAuth() {
    this.client.authStore.clear();
  }

  getAuthRecord() {
    const record = this.client.authStore.record;
    return record ? normalizeRecord(record) : null;
  }

  isAuthenticated() {
    return Boolean(this.client.authStore.isValid);
  }

  onAuthChange(callback) {
    return this.client.authStore.onChange((_token, record) => {
      callback(record ? normalizeRecord(record) : null);
    });
  }
}
