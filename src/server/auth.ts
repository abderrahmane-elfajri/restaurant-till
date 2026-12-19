import { isAdmin, type EveryAppUser } from "@every-app/sdk/server";

export class Refused extends Error {}

export function requireAdmin(user: EveryAppUser) {
  if (!isAdmin(user)) throw new Refused("Only an admin can do that.");
}

export function fail(message: string): never {
  throw new Refused(message);
}

export function changes(result: { meta?: { changes?: number } }): number {
  return result.meta?.changes ?? 0;
}
