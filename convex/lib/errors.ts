import { ConvexError } from 'convex/values';

/** Same answer for "no session", "wrong restaurant address" and "deactivated": nothing leaks. */
export const notSignedIn = () => new ConvexError({ code: 'NOT_SIGNED_IN' });
export const forbidden = () => new ConvexError({ code: 'FORBIDDEN' });
/** Used for a missing id and for an id that belongs to another restaurant. */
export const notFound = () => new ConvexError({ code: 'NOT_FOUND' });
export const badInput = (message: string) => new ConvexError({ code: 'BAD_INPUT', message });
