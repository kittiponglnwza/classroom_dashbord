export type ErrorCode = number | string | null;

/**
 * Base Application Error
 */
export class AppError extends Error {
  readonly code: ErrorCode;

  constructor(message: string, code: ErrorCode = null) {
    super(message);
    this.name = this.constructor.name;
    this.code = code;
    const captureStackTrace = (
      Error as unknown as { captureStackTrace?: (target: object, ctor?: unknown) => void }
    ).captureStackTrace;
    if (typeof captureStackTrace === 'function') {
      captureStackTrace(this, this.constructor);
    }
  }
}

/**
 * Network / Connection Failures
 */
export class NetworkError extends AppError {
  constructor(
    message: string = 'Network connection failed. Please check your internet connection.',
    code: ErrorCode = null
  ) {
    super(message, code);
  }
}

/**
 * Authentication & Token Expirations
 */
export class AuthError extends AppError {
  constructor(
    message: string = 'Authentication failed or session expired.',
    code: ErrorCode = 401
  ) {
    super(message, code);
  }
}

/**
 * Rate Limiting (Too Many Requests - 429)
 */
export class RateLimitError extends AppError {
  constructor(
    message: string = 'Too many requests. Please slow down and try again later.',
    code: ErrorCode = 429
  ) {
    super(message, code);
  }
}

/**
 * Validation & Input Failures
 */
export class ValidationError extends AppError {
  constructor(message: string, code: ErrorCode = null) {
    super(message, code);
  }
}

/**
 * Storage & Cache Failures
 */
export class StorageError extends AppError {
  constructor(
    message: string = 'Failed to write or read from local storage.',
    code: ErrorCode = null
  ) {
    super(message, code);
  }
}

/**
 * HTML/PDF Parsing Failures
 */
export class ParserError extends AppError {
  constructor(
    message: string = 'Failed to parse raw data source.',
    code: ErrorCode = null
  ) {
    super(message, code);
  }
}
