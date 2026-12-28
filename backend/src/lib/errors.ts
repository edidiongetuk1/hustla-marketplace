export class ApiError extends Error {
  readonly code: string;
  readonly status: number;

  constructor(message: string, code = "VALIDATION", status = 400) {
    super(message);
    this.name = "ApiError";
    this.code = code;
    this.status = status;
  }
}

export function fail(message: string, code = "VALIDATION", status = 400): never {
  throw new ApiError(message, code, status);
}
