export class DomainError extends Error {
  public readonly code: string;
  public readonly statusCode: number;
  public readonly details: Record<string, unknown>;

  constructor(
    code: string,
    message: string,
    statusCode = 400,
    details: Record<string, unknown> = {},
  ) {
    super(message);
    this.name = 'DomainError';
    this.code = code;
    this.statusCode = statusCode;
    this.details = details;
  }

  toJSON() {
    return {
      error: {
        code: this.code,
        message: this.message,
        details: this.details,
      },
    };
  }
}

export class UnauthorizedError extends DomainError {
  constructor(code = 'UNAUTHORIZED', message = 'Sesi tidak valid atau telah berakhir', details: Record<string, unknown> = {}) {
    super(code, message, 401, details);
    this.name = 'UnauthorizedError';
  }
}

export class ForbiddenError extends DomainError {
  constructor(code = 'FORBIDDEN_ROLE', message = 'Peran tidak memiliki izin untuk aksi ini', details: Record<string, unknown> = {}) {
    super(code, message, 403, details);
    this.name = 'ForbiddenError';
  }
}

export class NotFoundError extends DomainError {
  constructor(code = 'RESOURCE_NOT_FOUND', message = 'Data tidak ditemukan', details: Record<string, unknown> = {}) {
    super(code, message, 404, details);
    this.name = 'NotFoundError';
  }
}

export class ConflictError extends DomainError {
  constructor(code: string, message?: string, details: Record<string, unknown> = {}) {
    super(code, message ?? code, 409, details);
    this.name = 'ConflictError';
  }
}

export class ValidationError extends DomainError {
  constructor(code: string, message?: string, details: Record<string, unknown> = {}) {
    super(code, message ?? code, 422, details);
    this.name = 'ValidationError';
  }
}
