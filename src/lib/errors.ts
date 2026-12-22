// Typed errors. Route handlers convert them into consistent JSON responses.
export class AppError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
    public readonly details?: unknown,
  ) {
    super(message);
    this.name = "AppError";
  }
}

export const notFound = (message = "Resource not found") => new AppError(404, "NOT_FOUND", message);
export const unauthorized = (message = "Authentication required") => new AppError(401, "UNAUTHORIZED", message);
export const invalidSignature = () => new AppError(401, "INVALID_SIGNATURE", "Webhook signature is invalid");
export const duplicateEnquiry = (service: string) =>
  new AppError(409, "DUPLICATE_ENQUIRY", `This mobile number has already submitted an enquiry for ${service}`);
