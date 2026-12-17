import { ChatIdentity } from "@blue-orchid/domain";
import type { Viewer } from "@blue-orchid/graphql";
import { and, db, eq } from "void/db";

import { accountTable } from "../.void/better-auth-schema.ts";

/**
 * The website's viewer: a signed-in user with the Discord account they signed in with. Better Auth stores the
 * Discord user id as the account id, which is the id the bot follows by, so both share one list of follows.
 */
export const viewerOf = (user: { readonly id: string; readonly name: string }): Promise<Viewer | null> =>
  db
    .select({ accountId: accountTable.accountId })
    .from(accountTable)
    .where(and(eq(accountTable.userId, user.id), eq(accountTable.providerId, "discord")))
    .get()
    .then((account) =>
      account === undefined
        ? null
        : {
            id: user.id,
            name: user.name,
            identity: new ChatIdentity({ platform: "discord", userId: account.accountId }),
          },
    );
