import type { FastifyReply, FastifyRequest } from "fastify";
import { ZodError, z, type ZodType } from "zod";
import { AppError } from "./errors.js";

export function parseBody<S extends ZodType>(schema: S, data: unknown): z.output<S> {
  const result = schema.safeParse(data ?? {});
  if (!result.success) {
    throw validationError(result.error);
  }
  return result.data;
}

export function parseQuery<S extends ZodType>(schema: S, data: unknown): z.output<S> {
  const result = schema.safeParse(data ?? {});
  if (!result.success) {
    throw validationError(result.error);
  }
  return result.data;
}

function validationError(error: ZodError): AppError {
  const first = error.issues[0];
  const path = first && first.path.length > 0 ? `${first.path.join(".")}: ` : "";
  const message = first ? `${path}${first.message}` : "Request validation failed";
  return new AppError(400, "VALIDATION_ERROR", message, error.issues);
}

export function requireUser(request: FastifyRequest) {
  if (!request.user) {
    throw new AppError(401, "UNAUTHORIZED", "Authentication required");
  }
  return request.user;
}

export function requireAdmin(request: FastifyRequest) {
  const user = requireUser(request);
  if (user.role !== "ADMIN") {
    throw new AppError(403, "FORBIDDEN", "Administrator role required");
  }
  return user;
}

export function sendError(reply: FastifyReply, error: unknown) {
  if (error instanceof AppError) {
    return reply.code(error.statusCode).send({
      statusCode: error.statusCode,
      error: error.code,
      message: error.message,
    });
  }
  throw error;
}
