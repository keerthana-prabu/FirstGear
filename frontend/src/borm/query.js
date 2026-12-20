// Pure query compiler for BORM. Produces backend-agnostic options with
// PocketBase-style parameterized placeholders ({:p0}, {:p1}, ...).
// Values are never interpolated into the expression string.

import { BormValidationError } from './errors.js';

const FIELD_RE = /^[A-Za-z_][A-Za-z0-9_.]*$/;
const SORT_FIELD_RE = /^-?[A-Za-z_][A-Za-z0-9_.]*$/;

const SIMPLE_OPS = new Set(['=', '!=', '>', '>=', '<', '<=', '~', '!~']);
const ALL_OPS = new Set([...SIMPLE_OPS, 'in', 'notIn']);

function assertFieldName(field, allowLeadingDash = false) {
  const pattern = allowLeadingDash ? SORT_FIELD_RE : FIELD_RE;
  if (typeof field !== 'string' || !pattern.test(field)) {
    throw new BormValidationError(`Invalid field name: ${String(field)}`, {
      fieldErrors: { [allowLeadingDash ? 'sort' : 'where']: `Invalid field name: ${String(field)}` },
    });
  }
}

function normalizeList(input) {
  if (input === undefined || input === null || input === '') return [];
  const raw = Array.isArray(input) ? input : String(input).split(',');
  return raw.map((item) => String(item).trim()).filter(Boolean);
}

function normalizePositiveInt(value, fallback, name) {
  if (value === undefined || value === null) return fallback;
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 1) {
    throw new BormValidationError(`${name} must be a positive integer.`, {
      fieldErrors: { [name]: 'Must be a positive integer.' },
    });
  }
  return value;
}

function normalizeConditions(where) {
  if (where === undefined || where === null) return [];
  if (Array.isArray(where)) return where;
  if (typeof where === 'object') {
    return Object.entries(where).map(([field, value]) => ({ field, op: '=', value }));
  }
  throw new BormValidationError('where must be an object or array.', {
    fieldErrors: { where: 'Must be an object or array.' },
  });
}

export function compileQuery({ where, sort, page, perPage, expand, fields } = {}) {
  const safePage = normalizePositiveInt(page, 1, 'page');
  const safePerPage = normalizePositiveInt(perPage, 20, 'perPage');

  const sortList = normalizeList(sort);
  for (const s of sortList) assertFieldName(s, true);

  const expandList = normalizeList(expand);
  for (const e of expandList) assertFieldName(e, false);

  const fieldsList = normalizeList(fields);
  for (const f of fieldsList) assertFieldName(f, false);

  const conditions = normalizeConditions(where);
  const parts = [];
  const params = {};
  let paramIndex = 0;

  const bind = (value) => {
    if (value === undefined) {
      throw new BormValidationError('Filter value cannot be undefined.', {
        fieldErrors: { where: 'Filter value cannot be undefined.' },
      });
    }
    const key = `p${paramIndex++}`;
    params[key] = value;
    return `{:${key}}`;
  };

  for (const cond of conditions) {
    if (!cond || typeof cond !== 'object') {
      throw new BormValidationError('Each filter condition must be an object.', {
        fieldErrors: { where: 'Invalid condition.' },
      });
    }
    const { field, op = '=', value } = cond;
    assertFieldName(field, false);

    if (!ALL_OPS.has(op)) {
      throw new BormValidationError(`Unsupported filter operator: ${String(op)}`, {
        fieldErrors: { where: `Unsupported operator: ${String(op)}` },
      });
    }

    if (op === 'in') {
      if (!Array.isArray(value)) {
        throw new BormValidationError('Operator "in" requires an array value.', {
          fieldErrors: { where: 'Operator "in" requires an array.' },
        });
      }
      if (value.length === 0) {
        // Empty "in" can never match any row; self-contradiction works cleanly in PocketBase filters.
        parts.push(`(${field} = "" && ${field} != "")`);
      } else {
        const clauses = value.map((v) => `${field} = ${bind(v)}`);
        parts.push(`(${clauses.join(' || ')})`);
      }
      continue;
    }

    if (op === 'notIn') {
      if (!Array.isArray(value)) {
        throw new BormValidationError('Operator "notIn" requires an array value.', {
          fieldErrors: { where: 'Operator "notIn" requires an array.' },
        });
      }
      // Empty "notIn" excludes nothing, so we add no filter clause.
      if (value.length > 0) {
        const clauses = value.map((v) => `${field} != ${bind(v)}`);
        parts.push(`(${clauses.join(' && ')})`);
      }
      continue;
    }

    parts.push(`${field} ${op} ${bind(value)}`);
  }

  return {
    page: safePage,
    perPage: safePerPage,
    sort: sortList.length > 0 ? sortList.join(',') : '',
    expand: expandList.length > 0 ? expandList.join(',') : '',
    fields: fieldsList.length > 0 ? fieldsList.join(',') : '',
    filter: parts.length > 0 ? { expression: parts.join(' && '), params } : null,
  };
}
