import type { Plugin } from "graphql-yoga";
import { createYoga, isAsyncIterable } from "graphql-yoga";

import type { GraphQLContext } from "./context.ts";
import { boundedStoreReads } from "./cost.ts";
import { schema } from "./schema.ts";

export interface GraphQLHandler {
  readonly fetch: (request: Request, context: GraphQLContext) => Response | Promise<Response>;
}

export const graphqlPath = "/api/graphql";

/** TVmaze's data is CC BY-SA, so every answer carries the credit and the licence. */
export const credit = {
  source: "TVmaze",
  url: "https://www.tvmaze.com/",
  license: "CC BY-SA 4.0",
  licenseUrl: "https://creativecommons.org/licenses/by-sa/4.0/",
};

const publicApi: Plugin = {
  onValidate: ({ addValidationRule }) => addValidationRule(boundedStoreReads),
  onExecute: () => ({
    onExecuteDone: ({ result, setResult }) => {
      if (!isAsyncIterable(result)) {
        setResult({ ...result, extensions: { ...result.extensions, credit } });
      }
    },
  }),
};

/**
 * The public API: anyone may send any operation within the store-read bound. Errors that are not GraphQLErrors
 * reach clients masked as "Unexpected error". Other sites may call it, but never with the user's cookies, so only
 * the website sees its viewer. `explore` turns on GraphiQL; only local development sets it.
 */
export const makeGraphQLHandler = (options: { readonly explore: boolean }): GraphQLHandler => {
  const yoga = createYoga<GraphQLContext>({
    schema,
    graphqlEndpoint: graphqlPath,
    graphiql: options.explore,
    landingPage: false,
    cors: { credentials: false },
    plugins: [publicApi],
  });
  return { fetch: (request, context) => yoga.fetch(request, context) };
};
