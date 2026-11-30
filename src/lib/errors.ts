export class AppError extends Error {
  constructor(
    message: string,
    public readonly code: string = "APP_ERROR",
    public readonly status: number = 400,
    public readonly fieldErrors?: Record<string, string[]>,
  ) {
    super(message);
    this.name = "AppError";
  }
}

export class NotFoundError extends AppError {
  constructor(entity = "Record") {
    super(`${entity} not found`, "NOT_FOUND", 404);
  }
}

export class ForbiddenError extends AppError {
  constructor(message = "You do not have permission to perform this action") {
    super(message, "FORBIDDEN", 403);
  }
}

export class UnauthenticatedError extends AppError {
  constructor() {
    super("Authentication required", "UNAUTHENTICATED", 401);
  }
}

export class ConflictError extends AppError {
  constructor(message: string) {
    super(message, "CONFLICT", 409);
  }
}

export class ValidationError extends AppError {
  constructor(message: string, fieldErrors?: Record<string, string[]>) {
    super(message, "VALIDATION", 422, fieldErrors);
  }
}

/** Convert any thrown value into a client-safe message (never leaks internals). */
export function toSafeError(err: unknown): {
  message: string;
  code: string;
  status: number;
  fieldErrors?: Record<string, string[]>;
} {
  if (err instanceof AppError) {
    return { message: err.message, code: err.code, status: err.status, fieldErrors: err.fieldErrors };
  }
  return { message: "Something went wrong. The error has been logged.", code: "INTERNAL", status: 500 };
}
