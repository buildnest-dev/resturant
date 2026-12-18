import { cronJobs } from 'convex/server';
import { internal } from './_generated/api';

const crons = cronJobs();
// 22:30 UTC is 04:00 in India: yesterday is over everywhere in the country.
crons.daily('write yesterday report', { hourUTC: 22, minuteUTC: 30 }, internal.reports.closeDay, {});
export default crons;
