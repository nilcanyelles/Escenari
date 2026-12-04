/**
 * The public tools' input schemas (src/lib/mcp/tools/router.ts) as every
 * assistant's function calling takes them. zod writes JSON Schema 2020-12;
 * Gemini's function declarations take a subset of OpenAPI 3.0 (its `Schema`
 * object) or, through `parametersJsonSchema`, a subset of JSON Schema, and
 * a client that converts one into the other drops or rejects what it can't
 * map. So the router serves each public schema through portableJsonSchema,
 * which rewrites the few constructs zod emits that the OpenAPI subset lacks,
 * without changing what validates — the arguments are still checked by the
 * tool's own zod schema:
 *
 *   $schema                          dropped (the default dialect; Gemini's Schema has no such field)
 *   minimum/maximum at ±(2^53 − 1)   dropped (zod's integer bounds: noise, and too big for some parsers)
 *   exclusiveMinimum: n (a number)   → minimum: n + 1 for an integer, minimum: n for a number
 *   exclusiveMaximum: n              → maximum: n − 1 / maximum: n, likewise (OpenAPI 3.0 has
 *                                      them as booleans, Gemini's Schema not at all)
 *   additionalProperties: {}         → true (the same meaning, spelled the way OpenAPI tools expect)
 *
 * ChatGPT and Claude read the result exactly as before. scripts/test-mcp.mjs
 * walks the public schemas as tools/list serves them and checks they stay
 * inside what Gemini accepts.
 *
 * Import-free on purpose: the test loads this file straight into Node.
 */

/** Number.MAX_SAFE_INTEGER: the bound zod puts on every z.number().int(). */
const SAFE_INT = 9007199254740991;

/** Keywords whose value maps names to schemas (so the names themselves are never rewritten). */
const SCHEMA_MAPS = new Set(['properties', 'patternProperties', '$defs', 'definitions']);
/** Keywords whose value is data, not a schema. */
const DATA = new Set(['enum', 'default', 'const', 'examples', 'required']);

function isObject(v: unknown): v is Record<string, unknown> {
  return !!v && typeof v === 'object' && !Array.isArray(v);
}

/** One schema node, rewritten; its children (properties, items, …) are rewritten by the caller's recursion. */
function rewriteNode(node: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  const integer = node.type === 'integer';
  for (const [k, v] of Object.entries(node)) {
    if (k === '$schema') continue;
    if ((k === 'maximum' && v === SAFE_INT) || (k === 'minimum' && v === -SAFE_INT)) continue;
    if (k === 'exclusiveMinimum' && typeof v === 'number') {
      const min = integer ? Math.floor(v) + 1 : v;
      const had = typeof node.minimum === 'number' && node.minimum !== -SAFE_INT ? node.minimum : null;
      out.minimum = had == null ? min : Math.max(had, min);
      continue;
    }
    if (k === 'exclusiveMaximum' && typeof v === 'number') {
      const max = integer ? Math.ceil(v) - 1 : v;
      const had = typeof node.maximum === 'number' && node.maximum !== SAFE_INT ? node.maximum : null;
      out.maximum = had == null ? max : Math.min(had, max);
      continue;
    }
    // A minimum / maximum an exclusive bound already set (above) keeps the tighter of the two.
    if (k === 'minimum' && 'minimum' in out) continue;
    if (k === 'maximum' && 'maximum' in out) continue;
    if (k === 'additionalProperties' && isObject(v) && Object.keys(v).length === 0) {
      out[k] = true;
      continue;
    }
    out[k] = v;
  }
  return out;
}

/**
 * A JSON Schema (as zod's toJSONSchema writes it) with the constructs above
 * rewritten, at every depth. Values under `enum`, `default`, `const`,
 * `examples` and `required` are data, not schemas, and are left exactly as
 * they are; so are the names in `properties`. The input is not modified.
 */
export function portableJsonSchema<T>(schema: T): T {
  const walk = (v: unknown): unknown => {
    if (Array.isArray(v)) return v.map(walk);
    if (!isObject(v)) return v;
    const node = rewriteNode(v);
    for (const [k, x] of Object.entries(node)) {
      if (DATA.has(k)) continue;
      if (SCHEMA_MAPS.has(k) && isObject(x)) {
        node[k] = Object.fromEntries(Object.entries(x).map(([name, s]) => [name, walk(s)]));
      } else if (isObject(x) || Array.isArray(x)) {
        node[k] = walk(x);
      }
    }
    return node;
  };
  return walk(schema) as T;
}
