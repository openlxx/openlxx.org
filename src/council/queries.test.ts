import { describe, expect, it } from "vitest";
import { createUser, getUserByDisplayName } from "./queries/users_sql.js";
import { skipWithoutCouncilDb, withRollback } from "./testing.js";

describe.skipIf(skipWithoutCouncilDb)("council queries (Postgres)", () => {
  it("creates a user and finds it by display name in any case", () =>
    withRollback(async (db) => {
      const created = await createUser(db, {
        displayName: "Anna",
        passwordHash: "x",
        role: "member",
      });
      expect(created).toMatchObject({
        displayName: "Anna",
        role: "member",
        active: true,
        lastSeenAt: null,
      });
      expect(created?.cc0AgreedAt).toBeInstanceOf(Date);
      expect(await getUserByDisplayName(db, { displayName: "aNNA" })).toEqual(created);
      expect(await getUserByDisplayName(db, { displayName: "Boris" })).toBeNull();
    }));

  it("refuses a display name that differs only in case", () =>
    withRollback(async (db) => {
      await createUser(db, { displayName: "Anna", passwordHash: "x", role: "member" });
      await expect(
        createUser(db, { displayName: "ANNA", passwordHash: "y", role: "admin" })
      ).rejects.toMatchObject({
        code: "23505",
      });
    }));
});
