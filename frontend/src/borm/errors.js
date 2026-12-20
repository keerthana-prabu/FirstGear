// Centralized error types and user-friendly message mapping for BORM.
// No PocketBase SDK imports: SDK errors are inspected by shape (duck typing).

export class BormError extends Error {
  constructor(message = 'Something went wrong.', { status = 500, code = 'BORM_ERROR', fieldErrors = {}, cause } = {}) {
    super(message, cause !== undefined ? { cause } : undefined);
    this.name = 'BormError';
    this.status = status;
    this.code = code;
    this.fieldErrors = fieldErrors;
  }
}

export class BormNetworkError extends BormError {
  constructor(message = 'Cannot reach the server. Is PocketBase running?', opts = {}) {
    super(message, { ...opts, status: 0, code: 'NETWORK_ERROR' });
    this.name = 'BormNetworkError';
  }
}

export class BormAuthError extends BormError {
  constructor(message = 'Authentication failed.', opts = {}) {
    super(message, { ...opts, status: 401, code: 'AUTH_ERROR' });
    this.name = 'BormAuthError';
  }
}

export class BormForbiddenError extends BormError {
  constructor(message = 'You do not have access. Please log in again.', opts = {}) {
    super(message, { ...opts, status: 403, code: 'FORBIDDEN' });
    this.name = 'BormForbiddenError';
  }
}

export class BormNotFoundError extends BormError {
  constructor(message = 'Record not found.', opts = {}) {
    super(message, { ...opts, status: 404, code: 'NOT_FOUND' });
    this.name = 'BormNotFoundError';
  }
}

export class BormValidationError extends BormError {
  constructor(message = 'Validation failed.', { fieldErrors = {}, ...opts } = {}) {
    super(message, { ...opts, status: 400, code: 'VALIDATION_ERROR', fieldErrors });
    this.name = 'BormValidationError';
  }
}

export class BormConflictError extends BormError {
  constructor(message = 'A record with this value already exists.', { fieldErrors = {}, ...opts } = {}) {
    super(message, { ...opts, status: 400, code: 'CONFLICT', fieldErrors });
    this.name = 'BormConflictError';
  }
}

function extractFieldErrors(rawData) {
  if (!rawData || typeof rawData !== 'object') return {};
  const result = {};
  for (const [key, value] of Object.entries(rawData)) {
    if (typeof value === 'string') {
      result[key] = value;
    } else if (value && typeof value.message === 'string') {
      result[key] = value.message;
    }
  }
  return result;
}

function hasUniqueConflict(rawData) {
  if (!rawData || typeof rawData !== 'object') return false;
  return Object.values(rawData).some(
    (entry) => entry && (entry.code === 'validation_not_unique' || entry.code === 'slot_taken'),
  );
}

// Convert any SDK or unknown error into a BormError without importing the SDK.
export function mapSdkError(err) {
  if (err instanceof BormError) return err;

  const status = err?.status;
  const response = err?.response;
  const rawData = response?.data;
  const fieldErrors = extractFieldErrors(rawData);
  const message = response?.message || err?.message || 'Something went wrong.';

  // Aborted requests (e.g. cancelled network calls) still have no HTTP status.
  if (status === 0 || err?.isAbort) {
    return new BormNetworkError(err?.isAbort ? message : 'Cannot reach the server. Is PocketBase running?', {
      cause: err,
    });
  }

  if (status === 401) {
    return new BormAuthError(message, { fieldErrors, cause: err });
  }

  if (status === 403) {
    return new BormForbiddenError(message, { fieldErrors, cause: err });
  }

  if (status === 404) {
    return new BormNotFoundError(message, { fieldErrors, cause: err });
  }

  if (status === 400) {
    if (hasUniqueConflict(rawData)) {
      return new BormConflictError(message, { fieldErrors, cause: err });
    }
    return new BormValidationError(message, { fieldErrors, cause: err });
  }

  return new BormError(message, {
    status: typeof status === 'number' ? status : 500,
    fieldErrors,
    cause: err,
  });
}

// Produce a short sentence safe to show next to a form (matches the legacy memberBApi helper).
export function friendlyError(err) {
  if (!err) return 'Something went wrong.';
  if (err.status === 0) return 'Cannot reach the server. Is PocketBase running?';
  if (err.status === 401 || err.status === 403) return 'You do not have access. Please log in again.';

  const fieldEntries =
    err instanceof BormError && err.fieldErrors && Object.keys(err.fieldErrors).length > 0
      ? Object.entries(err.fieldErrors)
      : err.response?.data && typeof err.response.data === 'object'
        ? Object.entries(err.response.data).map(([k, v]) => [k, typeof v === 'string' ? v : v?.message])
        : [];

  const fields = fieldEntries
    .filter(([, msg]) => Boolean(msg))
    .map(([key, msg]) => `${key}: ${msg}`)
    .join(', ');

  return fields || err.response?.message || err.message || 'Something went wrong.';
}
