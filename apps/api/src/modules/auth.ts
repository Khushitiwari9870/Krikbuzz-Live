import type { FastifyInstance } from "fastify";
import { hash, verify, Algorithm } from "@node-rs/argon2";
import { Prisma } from "@krikbuzz/database";
import { prisma } from "@krikbuzz/database";
import { loginSchema, signupSchema, type UserPayload } from "@krikbuzz/shared";
import { adminEmails } from "../config/env.js";
import { issueToken } from "../middleware/auth.js";
import { parseBody } from "../middleware/validators.js";
import { AppError, conflict, unauthorized } from "../middleware/errors.js";
import type { User } from "@krikbuzz/database";

const ARGON2_OPTIONS = {
  algorithm: Algorithm.Argon2id,
  memorySize: 19456,
  timeCost: 2,
  parallelism: 1,
};

function toUserPayload(user: User): UserPayload {
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    role: user.role,
    createdAt: user.createdAt.toISOString(),
  };
}

function roleForEmail(email: string): "FAN" | "ADMIN" {
  return adminEmails.includes(email) ? "ADMIN" : "FAN";
}

export async function authRoutes(app: FastifyInstance): Promise<void> {
  app.post("/auth/signup", async (request, reply) => {
    const input = parseBody(signupSchema, request.body);
    let user: User;
    try {
      user = await prisma.user.create({
        data: {
          email: input.email,
          passwordHash: await hash(input.password, ARGON2_OPTIONS),
          name: input.name,
          role: roleForEmail(input.email),
        },
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
        throw conflict("An account with this email already exists");
      }
      throw error;
    }
    const token = await issueToken({ id: user.id, email: user.email, name: user.name, role: user.role });
    return reply.code(201).send({ token, user: toUserPayload(user) });
  });

  app.post("/auth/login", async (request) => {
    const input = parseBody(loginSchema, request.body);
    const user = await prisma.user.findUnique({ where: { email: input.email } });
    if (!user) {
      throw unauthorized("Invalid email or password");
    }
    const valid = await verify(user.passwordHash, input.password, {
      algorithm: Algorithm.Argon2id,
    }).catch(() => false);
    if (!valid) {
      throw unauthorized("Invalid email or password");
    }
    if (roleForEmail(user.email) === "ADMIN" && user.role !== "ADMIN") {
      user.role = "ADMIN";
      await prisma.user.update({ where: { id: user.id }, data: { role: "ADMIN" } });
    }
    const token = await issueToken({ id: user.id, email: user.email, name: user.name, role: user.role });
    return { token, user: toUserPayload(user) };
  });

  app.get("/users/me", async (request) => {
    if (!request.user) {
      throw new AppError(401, "UNAUTHORIZED", "Authentication required");
    }
    const user = await prisma.user.findUnique({ where: { id: request.user.id } });
    if (!user) {
      throw unauthorized("Account no longer exists");
    }
    return { user: toUserPayload(user) };
  });
}
