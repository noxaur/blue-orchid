import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { CallToolRequestSchema, ListToolsRequestSchema } from "@modelcontextprotocol/sdk/types.js";
import { graphql } from "graphql";

import type { GraphQLContext } from "./context.ts";
import { credit } from "./handler.ts";
import { schema } from "./schema.ts";

export const mcpPath = "/api/mcp";

const time = { type: "string", description: "ISO 8601 time, such as 2026-12-08T00:00:00Z" };
const release = "release { episode kind region airsAt }";

/**
 * Each tool runs one fixed operation of the public GraphQL API, so agents get the same data, checks and errors. The
 * arguments go in as the operation's variables, which GraphQL validates.
 */
const tools = [
  {
    name: "schedule",
    description:
      "Episode releases with from <= airsAt < to, earliest first, at most 31 days. kind is raw (Japanese broadcast), sub or dub; airsAt is UTC.",
    inputSchema: { type: "object", properties: { from: time, to: time }, required: ["from", "to"] },
    document: `query ($from: String!, $to: String!) {
      schedule(from: $from, to: $to) { show { id title } ${release} endsAt }
    }`,
  },
  {
    name: "search_shows",
    description: "Shows whose title contains the text, best match first. Use a show's id with the other tools.",
    inputSchema: {
      type: "object",
      properties: { search: { type: "string" }, limit: { type: "integer", minimum: 1, maximum: 100 } },
      required: ["search"],
    },
    document: `query ($search: String!, $limit: Int) {
      shows(search: $search, limit: $limit) { id title status season year }
    }`,
  },
  {
    name: "show",
    description: "One show by id, with its next release and all its stored releases.",
    inputSchema: { type: "object", properties: { id: { type: "string" } }, required: ["id"] },
    document: `query ($id: ID!) {
      show(id: $id) {
        id title episodes format status season year startDate endDate episodeMinutes siteIds
        nextRelease { ${release} endsAt }
        releases { ${release} }
      }
    }`,
  },
  {
    name: "updates",
    description:
      "Changes to shows that the tracker saw at or after since (at most 30 days back), newest first: a new or moved episode, or a new season. Leave showIds out for all shows.",
    inputSchema: {
      type: "object",
      properties: {
        since: time,
        showIds: { type: "array", items: { type: "string" }, maxItems: 100 },
        limit: { type: "integer", minimum: 1, maximum: 100 },
      },
      required: ["since"],
    },
    document: `query ($since: String!, $showIds: [ID!], $limit: Int) {
      updates(since: $since, showIds: $showIds, limit: $limit) {
        id detectedAt kind show { id title } ${release} previousAirsAt sequelNumber
      }
    }`,
  },
] as const;

const answer = (value: unknown, isError: boolean): CallToolResult => ({
  content: [{ type: "text", text: JSON.stringify(value) }],
  isError,
});

/** An MCP server over Streamable HTTP. It keeps no session, so each request gets its own server. */
export const handleMcp = (request: Request, context: GraphQLContext): Promise<Response> => {
  const server = new Server(
    { name: "blue-orchid", version: "1.0.0" },
    {
      capabilities: { tools: {} },
      instructions: `Anime release times from blue-orchid. Shows and air times come from ${credit.source} (${credit.url}) under ${credit.license}; credit it when you pass the data on.`,
    },
  );
  server.setRequestHandler(ListToolsRequestSchema, () => ({
    tools: tools.map(({ name, description, inputSchema }) => ({ name, description, inputSchema })),
  }));
  server.setRequestHandler(CallToolRequestSchema, ({ params }) => {
    const tool = tools.find((each) => each.name === params.name);
    if (tool === undefined) {
      return answer({ error: `There is no tool ${params.name}.` }, true);
    }
    return Promise.resolve(
      graphql({ schema, source: tool.document, variableValues: params.arguments ?? {}, contextValue: context }),
    ).then((result) =>
      result.errors === undefined
        ? answer({ data: result.data, credit }, false)
        : answer(
            { errors: result.errors.map((error) => ({ message: error.message, code: error.extensions["code"] })) },
            true,
          ),
    );
  });
  // With no sessionIdGenerator the transport keeps no session.
  const transport = new WebStandardStreamableHTTPServerTransport({ enableJsonResponse: true });
  return server.connect(transport).then(() => transport.handleRequest(request));
};
