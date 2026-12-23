/** Database and function types, derived from server/schema.ts. Types only: nothing here runs. */
import type {
  ActionBuilder,
  DataModelFromSchemaDefinition,
  DocumentByName,
  GenericActionCtx,
  GenericMutationCtx,
  GenericQueryCtx,
  MutationBuilder,
  QueryBuilder,
  TableNamesInDataModel,
} from 'convex/server';
import type { GenericId } from 'convex/values';
import type schema from './schema';

export type DataModel = DataModelFromSchemaDefinition<typeof schema>;
export type TableNames = TableNamesInDataModel<DataModel>;
export type Doc<T extends TableNames> = DocumentByName<DataModel, T>;
export type Id<T extends TableNames | '_storage'> = GenericId<T>;

export type QueryCtx = GenericQueryCtx<DataModel>;
export type MutationCtx = GenericMutationCtx<DataModel>;
export type ActionCtx = GenericActionCtx<DataModel>;

export type Builders = {
  query: QueryBuilder<DataModel, 'public'>;
  mutation: MutationBuilder<DataModel, 'public'>;
  action: ActionBuilder<DataModel, 'public'>;
  internalQuery: QueryBuilder<DataModel, 'internal'>;
  internalMutation: MutationBuilder<DataModel, 'internal'>;
  internalAction: ActionBuilder<DataModel, 'internal'>;
};
