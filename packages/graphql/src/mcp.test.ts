import { frieren, makeInMemory } from "@blue-orchid/core/testing";
import { describe, expect, it } from "@effect/vitest";
import { Effect, Schema } from "effect";

import type { GraphQLContext } from "./context.ts";
import { credit } from "./handler.ts";
import { handleMcp, mcpPath } from "./mcp.ts";

const rpc = (id: number, method: string, params: Record<string, unknown> = {}) =>
  new Request(`https://tracker.test${mcpPath}`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      accept: "application/json, text/event-stream",
      "mcp-protocol-version": "2025-06-18",
    },
    body: JSON.stringify({ jsonrpc: "2.0", id, method, params }),
  });

const ToolText = Schema.Struct({
  result: Schema.Struct({ content: Schema.Tuple([Schema.Struct({ text: Schema.String })]), isError: Schema.Boolean }),
});

/** A tool's answer, which is JSON in its text content. */
const text = (called: typeof ToolText.Type) =>
  Schema.decodeUnknownSync(Schema.fromJsonString(Schema.Unknown))(called.result.content[0].text);

describe("handleMcp", () => {
  it.live(
    "lists the tools and answers a call from the catalog, with TVmaze's credit",
    Effect.fn(function* () {
      const memory = yield* makeInMemory({ shows: [frieren] });
      const context: GraphQLContext = {
        run: (effect) => Effect.runPromise(effect.pipe(Effect.provide(memory.layer))),
        viewer: null,
      };
      const send = (request: Request) =>
        Effect.promise(() => handleMcp(request, context).then((response) => response.json()));

      const initialized = yield* send(
        rpc(1, "initialize", {
          protocolVersion: "2025-06-18",
          capabilities: {},
          clientInfo: { name: "test", version: "1" },
        }),
      );
      expect(initialized).toMatchObject({
        result: { serverInfo: { name: "blue-orchid" }, capabilities: { tools: {} } },
      });

      const listed = yield* send(rpc(2, "tools/list"));
      expect(listed).toMatchObject({
        result: {
          tools: [{ name: "schedule" }, { name: "search_shows" }, { name: "show" }, { name: "updates" }],
        },
      });

      const found = Schema.decodeUnknownSync(ToolText)(
        yield* send(rpc(3, "tools/call", { name: "search_shows", arguments: { search: "frieren" } })),
      );
      expect(found.result.isError).toBe(false);
      expect(text(found)).toEqual({
        data: { shows: [{ id: frieren.id, title: frieren.title, status: "finished", season: "fall", year: 2023 }] },
        credit,
      });

      const refused = Schema.decodeUnknownSync(ToolText)(
        yield* send(rpc(4, "tools/call", { name: "schedule", arguments: { from: "now", to: "later" } })),
      );
      expect(refused.result.isError).toBe(true);
      expect(text(refused)).toMatchObject({ errors: [{ code: "BAD_USER_INPUT" }] });
    }),
  );
});
