import { defineHandler } from "void";

import { handleMcpRequest } from "../../server/runtime.ts";

const handler = defineHandler((c) => handleMcpRequest(c.req.raw));

export { handler as DELETE, handler as GET, handler as POST };
