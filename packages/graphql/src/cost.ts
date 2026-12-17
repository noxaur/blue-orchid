import type { FragmentDefinitionNode, GraphQLCompositeType, SelectionSetNode, ValidationRule } from "graphql";
import { GraphQLError, getNamedType, isCompositeType, isListType, isNonNullType, Kind, typeFromAST } from "graphql";

/** Fields that read the store. Each one under a list would read it once per item. */
const storeReads = new Set([
  "Query.schedule",
  "Query.show",
  "Query.shows",
  "Query.updates",
  "Query.seasonShows",
  "Viewer.following",
  "Show.releases",
  "Show.nextRelease",
]);

/** How many store reads one operation may make, so a public query costs about as much as a page of the site. */
export const maxStoreReads = 5;

const tooCostly = (message: string) => new GraphQLError(message, { extensions: { code: "QUERY_TOO_COSTLY" } });

/**
 * The API is public, so one request must not read the store without bound. A store read may not sit under a list,
 * and an operation may make at most `maxStoreReads`, counting each use of a fragment.
 */
export const boundedStoreReads: ValidationRule = (context) => {
  const schema = context.getSchema();
  const fragments = new Map<string, FragmentDefinitionNode>();
  for (const definition of context.getDocument().definitions) {
    if (definition.kind === Kind.FRAGMENT_DEFINITION) {
      fragments.set(definition.name.value, definition);
    }
  }

  const reads = (selections: SelectionSetNode, parent: GraphQLCompositeType, underList: boolean): number | string => {
    let total = 0;
    for (const selection of selections.selections) {
      let found: number | string = 0;
      if (selection.kind === Kind.FIELD) {
        const field = "getFields" in parent ? parent.getFields()[selection.name.value] : undefined;
        if (field === undefined) {
          continue;
        }
        const coordinate = `${parent.name}.${selection.name.value}`;
        if (storeReads.has(coordinate) && underList) {
          return `${coordinate} reads the store, so it can't be asked for each item of a list. Ask for it once per item in its own query.`;
        }
        const unwrapped = isNonNullType(field.type) ? field.type.ofType : field.type;
        const type = getNamedType(field.type);
        const inner =
          selection.selectionSet === undefined || !isCompositeType(type)
            ? 0
            : reads(selection.selectionSet, type, underList || isListType(unwrapped));
        found = typeof inner === "string" ? inner : inner + (storeReads.has(coordinate) ? 1 : 0);
      } else if (selection.kind === Kind.INLINE_FRAGMENT) {
        const condition = selection.typeCondition === undefined ? parent : typeFromAST(schema, selection.typeCondition);
        found = isCompositeType(condition) ? reads(selection.selectionSet, condition, underList) : 0;
      } else {
        found = spreadReads(selection.name.value, underList);
      }
      if (typeof found === "string") {
        return found;
      }
      total += found;
    }
    return total;
  };

  // Each fragment is walked once per list context, so fragments that spread each other many times cost no more than
  // the document's size. A cycle counts nothing here; NoFragmentCyclesRule reports it.
  const known = new Map<string, number | string>();
  const active = new Set<string>();
  const spreadReads = (name: string, underList: boolean): number | string => {
    const key = `${name}:${underList}`;
    const fragment = fragments.get(name);
    const condition = fragment === undefined ? undefined : typeFromAST(schema, fragment.typeCondition);
    if (fragment === undefined || !isCompositeType(condition) || active.has(key)) {
      return 0;
    }
    const cached = known.get(key);
    if (cached !== undefined) {
      return cached;
    }
    active.add(key);
    const found = reads(fragment.selectionSet, condition, underList);
    active.delete(key);
    known.set(key, found);
    return found;
  };

  return {
    OperationDefinition: (operation) => {
      const root = schema.getRootType(operation.operation);
      const found = root === undefined || root === null ? 0 : reads(operation.selectionSet, root, false);
      if (typeof found === "string") {
        context.reportError(tooCostly(found));
      } else if (found > maxStoreReads) {
        context.reportError(tooCostly(`This operation reads the store ${found} times; the most is ${maxStoreReads}.`));
      }
    },
  };
};
