import crypto from "node:crypto";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";

import { getDb, sanitizeDbSecrets } from "./db.js";

export const AUTH_COOKIE_NAME = "ssm_session";
const TOKEN_TTL_SECONDS = 60 * 60 * 24 * 7; // 7 days
const BCRYPT_ROUNDS = 12;

let ephemeralSecret = null;
let warnedMissingSecret = false;

export function assertAuthConfigForProduction() {
  if (process.env.NODE_ENV === "production" && !process.env.JWT_SECRET?.trim()) {
    throw new Error("JWT_SECRET environment variable must be set in production.");
  }
}

function getJwtSecret() {
  const configured = process.env.JWT_SECRET?.trim();
  if (configured) return configured;

  if (process.env.NODE_ENV === "production") {
    throw new Error("JWT_SECRET environment variable must be set in production.");
  }

  if (!ephemeralSecret) {
    ephemeralSecret = crypto.randomBytes(48).toString("hex");
  }
  if (!warnedMissingSecret) {
    warnedMissingSecret = true;
    console.warn(
      "[auth] JWT_SECRET is not set in .env — using a temporary secret for this run. " +
        "Set JWT_SECRET in .env so login sessions stay valid after server restarts.",
    );
  }
  return ephemeralSecret;
}

export async function hashPassword(password) {
  return bcrypt.hash(password, BCRYPT_ROUNDS);
}

export async function verifyPassword(password, passwordHash) {
  return bcrypt.compare(password, passwordHash);
}

export function signSessionToken(user) {
  return jwt.sign({ sub: user.id, email: user.email }, getJwtSecret(), {
    algorithm: "HS256",
    expiresIn: TOKEN_TTL_SECONDS,
  });
}

export function verifySessionToken(token) {
  try {
    const payload = jwt.verify(token, getJwtSecret(), { algorithms: ["HS256"] });
    if (!payload || typeof payload !== "object" || typeof payload.sub !== "string") {
      return null;
    }
    return payload;
  } catch {
    return null;
  }
}

export function getAuthCookieOptions() {
  const isProd = process.env.NODE_ENV === "production";
  return {
    httpOnly: true,
    sameSite: "lax",
    secure: isProd,
    path: "/",
    maxAge: TOKEN_TTL_SECONDS * 1000,
  };
}

export function setAuthCookie(res, token) {
  res.cookie(AUTH_COOKIE_NAME, token, getAuthCookieOptions());
}

export function clearAuthCookie(res) {
  const { maxAge: _ignored, ...options } = getAuthCookieOptions();
  res.clearCookie(AUTH_COOKIE_NAME, options);
}

export async function getAuthenticatedUserFromRequest(req) {
  const token = req.cookies?.[AUTH_COOKIE_NAME];
  if (!token || typeof token !== "string") return null;

  const payload = verifySessionToken(token);
  if (!payload) return null;

  const db = getDb();
  const user = await db.get("SELECT id, email, created_at FROM users WHERE id = ?", payload.sub);

  if (!user) return null;
  return {
    id: user.id,
    email: user.email,
    createdAt: user.created_at,
  };
}

export async function requireAuth(req, res, next) {
  try {
    const user = await getAuthenticatedUserFromRequest(req);
    if (!user) {
      return res.status(401).json({ error: "Please log in to continue." });
    }
    req.user = user;
    return next();
  } catch (error) {
    return next(error);
  }
}

export function sanitizeSecretValues(text) {
  let result = sanitizeDbSecrets(text);
  const jwtSecret = process.env.JWT_SECRET?.trim();
  if (jwtSecret && jwtSecret.length >= 6) {
    result = result.split(jwtSecret).join("[REDACTED]");
  }
  return result;
}
