import { z } from "zod";
export const loginSchema = z.object({ organization: z.string().trim().min(1), email: z.string().trim().email(), password: z.string().min(1) });
export type Tokens = { accessToken: string; refreshToken: string; expiresIn: number };
export class ApiError extends Error { constructor(public status: number, message: string) { super(message); } }
const base = (process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:5100/api/v1").replace(/\/$/, "");
export async function api<T>(path: string, token?: string, body?: unknown): Promise<T> {
  const response = await fetch(`${base}${path}`, { method: body === undefined ? "GET" : "POST", headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(body !== undefined ? { "Content-Type": "application/json" } : {}) }, body: body === undefined ? undefined : JSON.stringify(body), cache: "no-store", signal: AbortSignal.timeout(12000) });
  if (response.status === 204) return undefined as T;
  const result = await response.json().catch(() => null);
  if (!response.ok || !result?.success) throw new ApiError(response.status, result?.message ?? "Request failed. Please try again.");
  return result.data as T;
}
