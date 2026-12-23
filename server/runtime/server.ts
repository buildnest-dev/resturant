/** query / mutation / action builders. Typed like the old ones, so function files read the same. */
import type { Builders } from '../types';

export type { ActionCtx, MutationCtx, QueryCtx } from '../types';

export interface Registered {
  kind: 'query' | 'mutation' | 'action';
  isPublic: boolean;
  args: Record<string, unknown>;
  handler: (ctx: any, args: any) => unknown;
}

const make = (kind: Registered['kind'], isPublic: boolean) => (def: Pick<Registered, 'args' | 'handler'>): Registered => ({ ...def, kind, isPublic });

export const query = make('query', true) as unknown as Builders['query'];
export const mutation = make('mutation', true) as unknown as Builders['mutation'];
export const action = make('action', true) as unknown as Builders['action'];
export const internalQuery = make('query', false) as unknown as Builders['internalQuery'];
export const internalMutation = make('mutation', false) as unknown as Builders['internalMutation'];
export const internalAction = make('action', false) as unknown as Builders['internalAction'];
