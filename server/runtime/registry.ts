/** Every callable function, by module name. A new module must be added here. */
import * as alerts from '../functions/alerts';
import * as auth from '../functions/auth';
import * as automations from '../functions/automations';
import * as bills from '../functions/bills';
import * as chat from '../functions/chat';
import * as devices from '../functions/devices';
import * as email from '../functions/email';
import * as feedback from '../functions/feedback';
import * as leads from '../functions/leads';
import * as menu from '../functions/menu';
import * as stock from '../functions/stock';
import * as orders from '../functions/orders';
import * as owners from '../functions/owners';
import * as payments from '../functions/payments';
import * as platform from '../functions/platform';
import * as platformAuth from '../functions/platformAuth';
import * as reports from '../functions/reports';
import * as requests from '../functions/requests';
import * as restaurants from '../functions/restaurants';
import * as seed from '../functions/seed';
import * as staff from '../functions/staff';
import * as staffAuth from '../functions/staffAuth';
import * as tables from '../functions/tables';
import * as vercel from '../functions/vercel';
import * as visits from '../functions/visits';
import type { Registered } from './server';

const MODULES: Record<string, object> = {
  alerts, auth, automations, bills, chat, devices, email, feedback, leads, menu, orders, owners, payments, platform,
  platformAuth, reports, requests, restaurants, seed, staff, staffAuth, stock, tables, vercel, visits,
};

const own = (o: object, k: string) => Object.prototype.hasOwnProperty.call(o, k);

/** "orders:live" -> the function, or null. */
export function findFunction(name: string): Registered | null {
  const [module, fn, ...rest] = name.split(':');
  if (rest.length || !module || !fn || !own(MODULES, module) || !own(MODULES[module], fn)) return null;
  const found = (MODULES[module] as Record<string, unknown>)[fn] as Registered | undefined;
  return found && typeof found.handler === 'function' ? found : null;
}
