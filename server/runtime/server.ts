/** query / mutation / action builders. Typed like the old ones, so function files read the same. */
import type * as G from '../../convex/_generated/server';

export type { ActionCtx, MutationCtx, QueryCtx } from '../../convex/_generated/server';

export interface Registered {
  kind: 'query' | 'mutation' | 'action';
  isPublic: boolean;
  args: Record<string, unknown>;
  handler: (ctx: any, args: any) => unknown;
}

const make = (kind: Registered['kind'], isPublic: boolean) => (def: Pick<Registered, 'args' | 'handler'>): Registered => ({ ...def, kind, isPublic });

export const query = make('query', true) as unknown as typeof G.query;
export const mutation = make('mutation', true) as unknown as typeof G.mutation;
export const action = make('action', true) as unknown as typeof G.action;
export const internalQuery = make('query', false) as unknown as typeof G.internalQuery;
export const internalMutation = make('mutation', false) as unknown as typeof G.internalMutation;
export const internalAction = make('action', false) as unknown as typeof G.internalAction;
