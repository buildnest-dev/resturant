/**
 * Checks arguments from the network against the `v.*` validators of a function. Unknown fields are
 * refused, and an id must come from the table the function asks for.
 */
import { ConvexError } from 'convex/values';
import { tableOf } from '../db/context';

const bad = (path: string) => new ConvexError({ code: 'BAD_INPUT', message: `Invalid value for ${path}.` });

const isPlainObject = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);

function check(validator: any, value: unknown, path: string): void {
  switch (validator.kind) {
    case 'any':
      return;
    case 'string':
      if (typeof value !== 'string' || value.length > 10_000) throw bad(path);
      return;
    case 'float64':
      if (typeof value !== 'number' || !Number.isFinite(value)) throw bad(path);
      return;
    case 'boolean':
      if (typeof value !== 'boolean') throw bad(path);
      return;
    case 'null':
      if (value !== null) throw bad(path);
      return;
    case 'literal':
      if (value !== validator.value) throw bad(path);
      return;
    case 'id': {
      const table = validator.tableName === '_storage' ? 'files' : validator.tableName;
      if (tableOf(value) !== table) throw bad(path);
      return;
    }
    case 'array':
      if (!Array.isArray(value) || value.length > 500) throw bad(path);
      value.forEach((item, i) => check(validator.element, item, `${path}[${i}]`));
      return;
    case 'object':
      checkFields(validator.fields, value, path);
      return;
    case 'union':
      for (const member of validator.members) {
        try {
          check(member, value, path);
          return;
        } catch {
          // try the next one
        }
      }
      throw bad(path);
    default:
      throw new Error(`Unsupported validator: ${validator.kind}`);
  }
}

export function checkFields(fields: Record<string, any>, value: unknown, path = 'args'): void {
  if (!isPlainObject(value)) throw bad(path);
  for (const key of Object.keys(value)) if (value[key] !== undefined && !Object.prototype.hasOwnProperty.call(fields, key)) throw bad(`${path}.${key}`);
  for (const [key, validator] of Object.entries(fields)) {
    if (value[key] === undefined) {
      if (validator.isOptional !== 'optional') throw bad(`${path}.${key}`);
      continue;
    }
    check(validator, value[key], `${path}.${key}`);
  }
}
