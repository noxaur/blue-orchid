import { defineHandler } from "void";
import { getUser } from "void/auth";

import { handleGraphQL } from "../../server/runtime.ts";
import { viewerOf } from "../../server/viewer.ts";

const handler = defineHandler((c) => {
  const user = getUser();
  return (user === null ? Promise.resolve(null) : viewerOf(user)).then((viewer) => handleGraphQL(c.req.raw, viewer));
});

export { handler as GET, handler as OPTIONS, handler as POST };
