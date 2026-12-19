import type { EveryAppUser } from "@every-app/sdk/server";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import { users } from "@/db/schema";

/** Creates the member's record on first sight; keeps the email current. */
export async function rememberUser(user: EveryAppUser) {
  await db
    .insert(users)
    .values({ id: user.id, email: user.email })
    .onConflictDoUpdate({
      target: users.id,
      set: { email: user.email },
      setWhere: sql`${users.email} <> excluded.email`,
    });
}
