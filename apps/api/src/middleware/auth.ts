import type { FastifyInstance } from "fastify";
import { SignJWT, jwtVerify } from "jose";
import { env } from "../config/env.js";
import { unauthorized, forbidden } from "./errors.js";

export interface AuthUser {
  id: string;
  email: string;
  name: string;
  role: "FAN" | "ADMIN";
}

const secretKey = new TextEncoder().encode(env.JWT_SECRET);

export async function issueToken(user: AuthUser): Promise<string> {
  return new SignJWT({ email: user.email, name: user.name, role: user.role })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(user.id)
    .setIssuedAt()
    .setExpirationTime(env.JWT_EXPIRES_IN)
    .sign(secretKey);
}

export async function verifyToken(token: string): Promise<AuthUser> {
  try {
    const { payload } = await jwtVerify(token, secretKey, { algorithms: ["HS256"] });
    const id = payload.sub;
    const email = typeof payload.email === "string" ? payload.email : "";
    const name = typeof payload.name === "string" ? payload.name : "";
    const role = payload.role === "ADMIN" ? "ADMIN" : "FAN";
    if (!id || !email) {
      throw unauthorized("Invalid authentication token");
    }
    return { id, email, name, role };
  } catch {
    throw unauthorized("Invalid or expired authentication token");
  }
}

export async function registerAuthDecorators(app: FastifyInstance): Promise<void> {
  app.decorateRequest("user", undefined);

  app.addHook("onRequest", async (request) => {
    const header = request.headers.authorization;
    if (typeof header === "string" && header.startsWith("Bearer ")) {
      const token = header.slice(7).trim();
      if (token.length > 0) {
        try {
          request.user = await verifyToken(token);
        } catch {
          request.user = undefined;
        }
      }
    }
  });
}

declare module "fastify" {
  interface FastifyRequest {
    user?: AuthUser;
  }
}
