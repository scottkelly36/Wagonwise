import type { FastifyInstance } from 'fastify';
import type { Clock } from '../../shared/ports/clock.js';
import type { DataScopes } from '../../shared/ports/data-scope.js';
import type { IdGenerator } from '../../shared/ports/id-generator.js';
import type { SalesMailer } from './application/ports.js';
import type { CallerDirectory } from './application/sales.js';
import {
  PostgresSalesRepository,
  type UntypedDb,
} from './infrastructure/postgres-sales-repository.js';
import { registerSalesRoutes } from './interface/routes.js';

// Re-exported so composition/ can type its wiring without reaching past this facade.
export type { UntypedDb } from './infrastructure/postgres-sales-repository.js';
export type { CallerDirectory, StaffCaller } from './application/sales.js';
export type { SalesMailer } from './application/ports.js';
export { ZohoSalesMailer } from './infrastructure/zoho-sales-mailer.js';

export interface SalesModuleDeps {
  readonly db: UntypedDb;
  readonly ids: IdGenerator;
  readonly clock: Clock;
  readonly dataScopes: DataScopes;
  /** Who a signed-in staff account is. Supplied by composition over `companies`. */
  readonly callers: CallerDirectory;
  /** Sends the emails written in the notebook; unset leaves the Send button off. */
  readonly mailer?: SalesMailer | undefined;
  /** The most sales emails in any 24 hours. */
  readonly dailyEmailCap: number;
}

export interface SalesModule {
  registerRoutes(app: FastifyInstance): void;
}

/**
 * `sales`' only public surface (AGENTS.md rule 6): WagonWise's own sales notebook, for WagonWise staff only. The firms being
 * approached, a log of each contact, and which stage each has reached. It sends an email only when WagonWise staff press Send on one, to a
 * limited company's saved mailbox, from WagonWise's own sales mailbox (`mailer`), after the playbook's rules are checked.
 */
export function createSalesModule(deps: SalesModuleDeps): SalesModule {
  const sales = new PostgresSalesRepository(deps.db);
  return {
    registerRoutes(app: FastifyInstance): void {
      registerSalesRoutes(app, {
        sales: { sales, ids: deps.ids, clock: deps.clock },
        mailer: deps.mailer,
        dailyEmailCap: deps.dailyEmailCap,
        callerDirectory: deps.callers,
        dataScopes: deps.dataScopes,
      });
    },
  };
}
