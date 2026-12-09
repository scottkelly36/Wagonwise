import {
  addRunningCostRequestSchema,
  jobCostsQuerySchema,
  outlookQuerySchema,
  changeRunningCostRequestSchema,
  setDriverRateRequestSchema,
  stopRunningCostRequestSchema,
  assignFuelVehicleRequestSchema,
  costingCompanyParamsSchema,
  fuelIdParamsSchema,
  fuelQuerySchema,
  importFuelRequestSchema,
} from '@wagonwise/contracts/costing';
import { congestionIdParamsSchema } from '@wagonwise/contracts/congestion';
import {
  collectInvoiceRequestSchema,
  paymentCompanyParamsSchema,
} from '@wagonwise/contracts/payments';
import {
  feedbackIdParamsSchema,
  listFeedbackQuerySchema,
  setFeedbackResolvedRequestSchema,
  setResearchContactRequestSchema,
} from '@wagonwise/contracts/feedback';
import {
  sendInvitesRequestSchema,
  sendLaunchEmailsRequestSchema,
  startTrialRequestSchema,
  testerIdParamsSchema,
} from '@wagonwise/contracts/signups';
import { portalEventsRequestSchema, usageSectionParamsSchema } from '@wagonwise/contracts/usage';
import { hoursCompanyParamsSchema, hoursSettingsSchema } from '@wagonwise/contracts/hours';
import {
  tachographCompanyParamsSchema,
  tachographActivityParamsSchema,
  tachographActivityQuerySchema,
  tachographDriverRulesRequestSchema,
  tachographFileParamsSchema,
  tachographHistoryParamsSchema,
  tachographSettingsSchema,
  uploadTachographFileRequestSchema,
} from '@wagonwise/contracts/tachograph';
import {
  listParkingSpotsQuerySchema,
  safeParkingSpotIdParamsSchema,
  saveParkingSpotRequestSchema,
  spotSuggestionIdParamsSchema,
} from '@wagonwise/contracts/parking';
import {
  createItemTypeRequestSchema,
  itemTypeBodySchema,
  bookRepairRequestSchema,
  importDatesRequestSchema,
  completeRepairRequestSchema,
  maintenanceCompanyParamsSchema,
  maintenanceItemParamsSchema,
  maintenanceVehicleItemParamsSchema,
  maintenanceVehicleParamsSchema,
  markDoneRequestSchema,
  updateMyRemindersRequestSchema,
  updateReminderSettingsRequestSchema,
  repairParamsSchema,
  repairsQuerySchema,
  setDueRequestSchema,
} from '@wagonwise/contracts/maintenance';
import {
  checkResultParamsSchema,
  checkResultPhotoParamsSchema,
  checkResultsQuerySchema,
  checkTemplateIdParamsSchema,
  checksCompanyParamsSchema,
  createCheckTemplateRequestSchema,
  defectIdParamsSchema,
  defectsQuerySchema,
  setDefectStatusRequestSchema,
  updateCheckSettingsRequestSchema,
  updateCheckTemplateRequestSchema,
} from '@wagonwise/contracts/checks';
import {
  addCostRequestSchema,
  addInvoiceLineRequestSchema,
  changeCostRequestSchema,
  costIdParamsSchema,
  financeQuerySchema,
  generateInvoicesRequestSchema,
  invoiceIdParamsSchema,
  invoiceLineParamsSchema,
  planCompanyParamsSchema,
  scheduleCapacityRequestSchema,
  setPriceRequestSchema,
  stopCostRequestSchema,
  updateBillingDetailsRequestSchema,
} from '@wagonwise/contracts/billing';
import {
  accountSettingsSchema,
  companySettingsParamsSchema,
  createCompanyRequestSchema,
  sendAccountEmailRequestSchema,
  setAccountStateRequestSchema,
  updateCompanySettingsRequestSchema,
} from '@wagonwise/contracts/companies';
import {
  createFleetVehicleRequestSchema,
  driverLinkIdParamsSchema,
  fleetCompanyIdParamsSchema,
  fleetVehicleIdParamsSchema,
  inviteDriverRequestSchema,
  setDriverLinkLabelRequestSchema,
  assignDriverVehicleRequestSchema,
  updateFleetVehicleRequestSchema,
} from '@wagonwise/contracts/fleet';
import {
  hazardReportIdParamsSchema,
  moderateHazardRequestSchema,
} from '@wagonwise/contracts/hazards';
import {
  assignJobRequestSchema,
  createJobRequestSchema,
  jobCompanyIdParamsSchema,
  jobIdParamsSchema,
  jobReportRequestSchema,
  previewJobRouteRequestSchema,
  proofOfDeliveryQuerySchema,
  setJobCommercialRequestSchema,
} from '@wagonwise/contracts/jobs';
import {
  markPlaceRequestSchema,
  moderatePlaceRequestSchema,
  placeIdParamsSchema,
  placesCompanyParamsSchema,
  updatePlaceRequestSchema,
} from '@wagonwise/contracts/places';
import { auditPackQuerySchema, auditVehicleParamsSchema } from '@wagonwise/contracts/audit';
import {
  addEntryRequestSchema,
  createProspectRequestSchema,
  entryIdParamsSchema,
  importRequestSchema,
  prospectIdParamsSchema,
  sendEmailRequestSchema,
  updateProspectRequestSchema,
} from '@wagonwise/contracts/sales';
import {
  createReferralRequestSchema,
  referralCodeParamsSchema,
  referralIdParamsSchema,
  setReferralStatusRequestSchema,
} from '@wagonwise/contracts/referrals';
import {
  announcementIdParamsSchema,
  createAnnouncementRequestSchema,
} from '@wagonwise/contracts/announcements';
import { listSosQuerySchema, sosIdParamsSchema } from '@wagonwise/contracts/sos';
import { wordsToLocationRequestSchema } from '@wagonwise/contracts/what3words';
import { createInviteCodesRequestSchema } from '@wagonwise/contracts/identity';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { authenticateOrReject } from './auth/authenticate.js';
import type { CoreMethod } from './core-client.js';
import type { StaffRouteDeps } from './staff-routes.js';

const noParams = z.object({});

interface Forward {
  readonly method: CoreMethod;
  /** Fastify's pattern; core serves the same path, with the validated params filled in. */
  readonly path: string;
  readonly params: z.ZodType<Record<string, string>>;
  readonly body?: z.ZodType;
  /** The query string, when the route takes one: validated, and passed on to core. */
  readonly query?: z.ZodType<Record<string, unknown>>;
}

/** The dashboard's pages that moved from the driver sign-in to staff accounts (P2-M1.12c). */
const FORWARDS: readonly Forward[] = [
  // WagonWise admins only; core decides.
  { method: 'GET', path: '/staff/companies', params: noParams },
  { method: 'POST', path: '/staff/companies', params: noParams, body: createCompanyRequestSchema },
  // A company's own settings: how long delivery photos are kept. Its managers choose; core decides who may.
  { method: 'GET', path: '/staff/companies/:id/settings', params: companySettingsParamsSchema },
  {
    method: 'PUT',
    path: '/staff/companies/:id/settings',
    params: companySettingsParamsSchema,
    body: updateCompanySettingsRequestSchema,
  },
  // Whether a company may use WagonWise (trial, active, overdue, paused). WagonWise staff read and move any company's; a company's own
  // staff read their own for the banner. Core decides who may. A paused company's changes are refused by core with account_paused.
  {
    method: 'GET',
    path: '/staff/companies/:id/account-state',
    params: companySettingsParamsSchema,
  },
  {
    method: 'PUT',
    path: '/staff/companies/:id/account-state',
    params: companySettingsParamsSchema,
    body: setAccountStateRequestSchema,
  },
  // Writing to a company about its account by hand, or sending oneself a test copy. WagonWise staff only; core decides.
  {
    method: 'POST',
    path: '/staff/companies/:id/account-emails',
    params: companySettingsParamsSchema,
    body: sendAccountEmailRequestSchema,
  },
  // One pass of the automatic account rules now. WagonWise staff only; core decides.
  { method: 'POST', path: '/staff/account-rules/run', params: noParams },
  {
    method: 'GET',
    path: '/staff/companies/:id/account-history',
    params: companySettingsParamsSchema,
  },
  // Payment details on the provider's hosted page (a company's billing people), and collecting an issued invoice (WagonWise staff).
  // Core decides who may; with no provider connected core says so.
  { method: 'GET', path: '/staff/payments/status', params: noParams },
  { method: 'POST', path: '/staff/payments/setup', params: noParams },
  {
    method: 'POST',
    path: '/staff/payments/collect',
    params: noParams,
    body: collectInvoiceRequestSchema,
  },
  { method: 'GET', path: '/staff/companies/:id/payments', params: paymentCompanyParamsSchema },
  { method: 'GET', path: '/staff/company/account-state', params: noParams },
  { method: 'GET', path: '/staff/account-settings', params: noParams },
  {
    method: 'PUT',
    path: '/staff/account-settings',
    params: noParams,
    body: accountSettingsSchema,
  },
  // Walk-round check lists a company builds for itself: its staff see them, fleet managers build them. Core decides.
  { method: 'GET', path: '/staff/checks/starter', params: noParams },
  {
    method: 'GET',
    path: '/staff/checks/companies/:companyId/templates',
    params: checksCompanyParamsSchema,
  },
  {
    method: 'POST',
    path: '/staff/checks/companies/:companyId/templates',
    params: checksCompanyParamsSchema,
    body: createCheckTemplateRequestSchema,
  },
  {
    method: 'PUT',
    path: '/staff/checks/templates/:id',
    params: checkTemplateIdParamsSchema,
    body: updateCheckTemplateRequestSchema,
  },
  { method: 'DELETE', path: '/staff/checks/templates/:id', params: checkTemplateIdParamsSchema },
  // What drivers' walk-round checks found, for the office: results, one check in full with its photos, and the
  // defects to work through. Core decides who may see and change them.
  {
    method: 'GET',
    path: '/staff/checks/companies/:companyId/results',
    params: checksCompanyParamsSchema,
    query: checkResultsQuerySchema,
  },
  { method: 'GET', path: '/staff/checks/results/:id', params: checkResultParamsSchema },
  {
    method: 'GET',
    path: '/staff/checks/results/:id/photos/:itemId',
    params: checkResultPhotoParamsSchema,
  },
  {
    method: 'GET',
    path: '/staff/checks/companies/:companyId/defects',
    params: checksCompanyParamsSchema,
    query: defectsQuerySchema,
  },
  {
    method: 'PUT',
    path: '/staff/checks/defects/:id/status',
    params: defectIdParamsSchema,
    body: setDefectStatusRequestSchema,
  },
  // A firm's rules about sending a vehicle out: its staff read them, fleet managers change them. Core decides.
  {
    method: 'GET',
    path: '/staff/checks/companies/:companyId/settings',
    params: checksCompanyParamsSchema,
  },
  {
    method: 'PUT',
    path: '/staff/checks/companies/:companyId/settings',
    params: checksCompanyParamsSchema,
    body: updateCheckSettingsRequestSchema,
  },
  // WagonWise's own billing details, printed on invoices. WagonWise admins only; core decides.
  { method: 'GET', path: '/staff/billing/details', params: noParams },
  {
    method: 'PUT',
    path: '/staff/billing/details',
    params: noParams,
    body: updateBillingDetailsRequestSchema,
  },
  // What each company pays for: price per vehicle and the vehicle capacity. WagonWise admins only; core decides.
  { method: 'GET', path: '/staff/billing/companies', params: noParams },
  {
    method: 'GET',
    path: '/staff/billing/companies/:companyId/capacity',
    params: planCompanyParamsSchema,
  },
  {
    method: 'POST',
    path: '/staff/billing/companies/:companyId/capacity',
    params: planCompanyParamsSchema,
    body: scheduleCapacityRequestSchema,
  },
  {
    method: 'PUT',
    path: '/staff/billing/companies/:companyId/price',
    params: planCompanyParamsSchema,
    body: setPriceRequestSchema,
  },
  // A company's own plan and issued invoices, for its billing managers (`manage_billing`). Core decides.
  { method: 'GET', path: '/staff/billing/my/plan', params: noParams },
  { method: 'GET', path: '/staff/billing/my/invoices', params: noParams },
  // WagonWise's own finances: the costs an admin enters, and the report setting them against invoices. Admins only.
  {
    method: 'GET',
    path: '/staff/billing/finance',
    params: noParams,
    query: financeQuerySchema,
  },
  { method: 'POST', path: '/staff/billing/costs', params: noParams, body: addCostRequestSchema },
  {
    method: 'PUT',
    path: '/staff/billing/costs/:id',
    params: costIdParamsSchema,
    body: changeCostRequestSchema,
  },
  {
    method: 'POST',
    path: '/staff/billing/costs/:id/stop',
    params: costIdParamsSchema,
    body: stopCostRequestSchema,
  },
  { method: 'DELETE', path: '/staff/billing/costs/:id', params: costIdParamsSchema },
  // How the signed-in person who books vehicles in is reminded: email each morning, or only in the portal.
  { method: 'GET', path: '/staff/maintenance/my-reminders', params: noParams },
  {
    method: 'PUT',
    path: '/staff/maintenance/my-reminders',
    params: noParams,
    body: updateMyRemindersRequestSchema,
  },
  // How a company's reminders go (email, text or both) and how many texts it has used this month.
  {
    method: 'GET',
    path: '/staff/maintenance/companies/:companyId/reminder-settings',
    params: maintenanceCompanyParamsSchema,
  },
  {
    method: 'PUT',
    path: '/staff/maintenance/companies/:companyId/reminder-settings',
    params: maintenanceCompanyParamsSchema,
    body: updateReminderSettingsRequestSchema,
  },
  // Fleet maintenance: what a company tracks, and when each item is next due on each vehicle. Core decides who may.
  { method: 'GET', path: '/staff/maintenance/starter', params: noParams },
  {
    method: 'GET',
    path: '/staff/maintenance/companies/:companyId/items',
    params: maintenanceCompanyParamsSchema,
  },
  {
    method: 'POST',
    path: '/staff/maintenance/companies/:companyId/items',
    params: maintenanceCompanyParamsSchema,
    body: createItemTypeRequestSchema,
  },
  {
    method: 'PUT',
    path: '/staff/maintenance/items/:id',
    params: maintenanceItemParamsSchema,
    body: itemTypeBodySchema,
  },
  { method: 'DELETE', path: '/staff/maintenance/items/:id', params: maintenanceItemParamsSchema },
  {
    method: 'GET',
    path: '/staff/maintenance/companies/:companyId/overview',
    params: maintenanceCompanyParamsSchema,
  },
  {
    method: 'GET',
    path: '/staff/maintenance/vehicles/:vehicleId',
    params: maintenanceVehicleParamsSchema,
  },
  { method: 'GET', path: '/staff/maintenance/lookup-status', params: noParams },
  {
    method: 'POST',
    path: '/staff/maintenance/companies/:companyId/lookup',
    params: maintenanceCompanyParamsSchema,
  },
  {
    method: 'POST',
    path: '/staff/maintenance/vehicles/:vehicleId/lookup',
    params: maintenanceVehicleParamsSchema,
  },
  {
    method: 'PUT',
    path: '/staff/maintenance/vehicles/:vehicleId/items/:itemId/due',
    params: maintenanceVehicleItemParamsSchema,
    body: setDueRequestSchema,
  },
  {
    method: 'POST',
    path: '/staff/maintenance/vehicles/:vehicleId/items/:itemId/done',
    params: maintenanceVehicleItemParamsSchema,
    body: markDoneRequestSchema,
  },
  {
    method: 'POST',
    path: '/staff/maintenance/companies/:companyId/import',
    params: maintenanceCompanyParamsSchema,
    body: importDatesRequestSchema,
  },
  // Costing: a fuel card statement imported and matched to vehicles. Core decides who may.
  {
    method: 'POST',
    path: '/staff/costing/companies/:companyId/fuel/import',
    params: costingCompanyParamsSchema,
    body: importFuelRequestSchema,
  },
  {
    method: 'GET',
    path: '/staff/costing/companies/:companyId/fuel',
    params: costingCompanyParamsSchema,
    query: fuelQuerySchema,
  },
  {
    method: 'GET',
    path: '/staff/costing/companies/:companyId/fuel/unmatched',
    params: costingCompanyParamsSchema,
  },
  {
    method: 'POST',
    path: '/staff/costing/companies/:companyId/fuel/rematch',
    params: costingCompanyParamsSchema,
  },
  {
    method: 'GET',
    path: '/staff/costing/companies/:companyId/fuel/imports',
    params: costingCompanyParamsSchema,
  },
  {
    method: 'POST',
    path: '/staff/costing/fuel/:id/vehicle',
    params: fuelIdParamsSchema,
    body: assignFuelVehicleRequestSchema,
  },
  { method: 'DELETE', path: '/staff/costing/fuel/imports/:id', params: fuelIdParamsSchema },
  // What each job delivered in a month cost, and what each vehicle and customer made (manage_billing; core decides).
  {
    method: 'GET',
    path: '/staff/costing/companies/:companyId/job-costs',
    params: costingCompanyParamsSchema,
    query: jobCostsQuerySchema,
  },
  // The last six months and a look ahead (manage_billing; core decides).
  {
    method: 'GET',
    path: '/staff/costing/companies/:companyId/outlook',
    params: costingCompanyParamsSchema,
    query: outlookQuerySchema,
  },
  // Running costs and what drivers cost an hour (manage_billing; core decides).
  {
    method: 'GET',
    path: '/staff/costing/companies/:companyId/running-costs',
    params: costingCompanyParamsSchema,
  },
  {
    method: 'POST',
    path: '/staff/costing/companies/:companyId/running-costs',
    params: costingCompanyParamsSchema,
    body: addRunningCostRequestSchema,
  },
  {
    method: 'POST',
    path: '/staff/costing/running-costs/:id/change',
    params: fuelIdParamsSchema,
    body: changeRunningCostRequestSchema,
  },
  {
    method: 'POST',
    path: '/staff/costing/running-costs/:id/stop',
    params: fuelIdParamsSchema,
    body: stopRunningCostRequestSchema,
  },
  { method: 'DELETE', path: '/staff/costing/running-costs/:id', params: fuelIdParamsSchema },
  {
    method: 'GET',
    path: '/staff/costing/companies/:companyId/driver-rates',
    params: costingCompanyParamsSchema,
  },
  {
    method: 'PUT',
    path: '/staff/costing/companies/:companyId/driver-rates',
    params: costingCompanyParamsSchema,
    body: setDriverRateRequestSchema,
  },
  { method: 'DELETE', path: '/staff/costing/driver-rates/:id', params: fuelIdParamsSchema },
  // Parking spots: list, add, change and delete, for WagonWise staff (core decides).
  {
    method: 'GET',
    path: '/staff/parking/spots',
    params: noParams,
    query: listParkingSpotsQuerySchema,
  },
  {
    method: 'POST',
    path: '/staff/parking/spots',
    params: noParams,
    body: saveParkingSpotRequestSchema,
  },
  {
    method: 'PUT',
    path: '/staff/parking/spots/:id',
    params: safeParkingSpotIdParamsSchema,
    body: saveParkingSpotRequestSchema,
  },
  { method: 'DELETE', path: '/staff/parking/spots/:id', params: safeParkingSpotIdParamsSchema },
  // Drivers' suggested changes to spots, waiting for approval.
  { method: 'GET', path: '/staff/parking/suggestions', params: noParams },
  {
    method: 'POST',
    path: '/staff/parking/suggestions/:id/approve',
    params: spotSuggestionIdParamsSchema,
  },
  {
    method: 'POST',
    path: '/staff/parking/suggestions/:id/reject',
    params: spotSuggestionIdParamsSchema,
  },
  // What drivers sent through the app's feedback box, and marking it resolved (WagonWise staff only; core decides).
  {
    method: 'GET',
    path: '/staff/feedback',
    params: noParams,
    query: listFeedbackQuerySchema,
  },
  {
    method: 'PUT',
    path: '/staff/feedback/:id/resolved',
    params: feedbackIdParamsSchema,
    body: setFeedbackResolvedRequestSchema,
  },
  // Market research contact: a company's staff say whether WagonWise may ask them for feedback (their own answer only); WagonWise staff
  // read the people who said yes. Core decides who may.
  { method: 'GET', path: '/staff/research-contact', params: noParams },
  {
    method: 'PUT',
    path: '/staff/research-contact',
    params: noParams,
    body: setResearchContactRequestSchema,
  },
  { method: 'GET', path: '/staff/research-contacts', params: noParams },
  // Congestion reports: see them all, remove one, clear the ones whose time has run out (WagonWise staff only; core decides).
  { method: 'GET', path: '/staff/congestion/reports', params: noParams },
  { method: 'DELETE', path: '/staff/congestion/reports/:id', params: congestionIdParamsSchema },
  { method: 'POST', path: '/staff/congestion/reports/clear-expired', params: noParams },
  // How the app is being used, one view at a time (WagonWise staff only; core decides).
  { method: 'GET', path: '/staff/usage/:section', params: usageSectionParamsSchema },
  // Pages and form steps from a company's staff in the portal. The company is taken from who is signed in; core decides.
  {
    method: 'POST',
    path: '/staff/usage/portal-events',
    params: noParams,
    body: portalEventsRequestSchema,
  },
  // The landing page's tester list (WagonWise staff only; core decides).
  { method: 'GET', path: '/staff/signups', params: noParams },
  {
    method: 'POST',
    path: '/staff/signups/invite',
    params: noParams,
    body: sendInvitesRequestSchema,
  },
  {
    method: 'POST',
    path: '/staff/signups/launch-email',
    params: noParams,
    body: sendLaunchEmailsRequestSchema,
  },
  // Make a registered firm a company on a free trial and email its first admin the join link (core decides who may).
  {
    method: 'POST',
    path: '/staff/signups/:id/start-trial',
    params: testerIdParamsSchema,
    body: startTrialRequestSchema,
  },
  { method: 'DELETE', path: '/staff/signups/:id', params: testerIdParamsSchema },
  // A vehicle's audit pack: checks, defects, repairs and maintenance for a period (core decides who may read it).
  {
    method: 'GET',
    path: '/staff/audit/vehicles/:vehicleId',
    params: auditVehicleParamsSchema,
    query: auditPackQuerySchema,
  },
  // WagonWise's own sales notebook: the firms being approached and a log of each contact (WagonWise staff only; core decides).
  { method: 'GET', path: '/staff/sales', params: noParams },
  {
    method: 'POST',
    path: '/staff/sales/prospects',
    params: noParams,
    body: createProspectRequestSchema,
  },
  {
    method: 'PUT',
    path: '/staff/sales/prospects/:id',
    params: prospectIdParamsSchema,
    body: updateProspectRequestSchema,
  },
  { method: 'DELETE', path: '/staff/sales/prospects/:id', params: prospectIdParamsSchema },
  {
    method: 'POST',
    path: '/staff/sales/prospects/:id/entries',
    params: prospectIdParamsSchema,
    body: addEntryRequestSchema,
  },
  { method: 'DELETE', path: '/staff/sales/entries/:id', params: entryIdParamsSchema },
  // Sends one email from the notebook through WagonWise's Zoho mailbox, after core checks the firm may be emailed (WagonWise staff only).
  { method: 'GET', path: '/staff/sales/email-status', params: noParams },
  {
    method: 'POST',
    path: '/staff/sales/prospects/:id/send-email',
    params: prospectIdParamsSchema,
    body: sendEmailRequestSchema,
  },
  { method: 'POST', path: '/staff/sales/import', params: noParams, body: importRequestSchema },
  // Drivers recommending WagonWise to their firm: the list, a code lookup, recording a firm, and moving one on (WagonWise staff only; core decides).
  { method: 'GET', path: '/staff/referrals', params: noParams },
  { method: 'GET', path: '/staff/referrals/codes/:code', params: referralCodeParamsSchema },
  { method: 'POST', path: '/staff/referrals', params: noParams, body: createReferralRequestSchema },
  {
    method: 'PUT',
    path: '/staff/referrals/:id/status',
    params: referralIdParamsSchema,
    body: setReferralStatusRequestSchema,
  },
  // Notes to the drivers about what has changed in the app (WagonWise staff only; core decides).
  { method: 'GET', path: '/staff/announcements', params: noParams },
  {
    method: 'POST',
    path: '/staff/announcements',
    params: noParams,
    body: createAnnouncementRequestSchema,
  },
  { method: 'DELETE', path: '/staff/announcements/:id', params: announcementIdParamsSchema },
  // Driver hours sharing: the firm's switch, and the statuses of drivers who agreed to share. Core decides who may.
  {
    method: 'GET',
    path: '/staff/hours/companies/:companyId/settings',
    params: hoursCompanyParamsSchema,
  },
  {
    method: 'PUT',
    path: '/staff/hours/companies/:companyId/settings',
    params: hoursCompanyParamsSchema,
    body: hoursSettingsSchema,
  },
  {
    method: 'GET',
    path: '/staff/hours/companies/:companyId/status',
    params: hoursCompanyParamsSchema,
  },
  // Tachograph files: the firm's choices, uploading a driver card or vehicle unit file, the tracker's data, a file back as received, and
  // deleting one. Core decides who may.
  {
    method: 'GET',
    path: '/staff/tachograph/companies/:companyId/settings',
    params: tachographCompanyParamsSchema,
  },
  {
    method: 'PUT',
    path: '/staff/tachograph/companies/:companyId/settings',
    params: tachographCompanyParamsSchema,
    body: tachographSettingsSchema,
  },
  {
    method: 'GET',
    path: '/staff/tachograph/companies/:companyId/files',
    params: tachographCompanyParamsSchema,
  },
  {
    method: 'GET',
    path: '/staff/tachograph/companies/:companyId/activity/:driverId',
    params: tachographActivityParamsSchema,
    query: tachographActivityQuerySchema,
  },
  // Which drivers' hours rules a driver's card files are checked against.
  {
    method: 'PUT',
    path: '/staff/tachograph/companies/:companyId/drivers/:driverId/rules',
    params: tachographActivityParamsSchema,
    body: tachographDriverRulesRequestSchema,
  },
  {
    method: 'GET',
    path: '/staff/tachograph/companies/:companyId/history/:kind/:subjectId',
    params: tachographHistoryParamsSchema,
  },
  {
    method: 'POST',
    path: '/staff/tachograph/companies/:companyId/files',
    params: tachographCompanyParamsSchema,
    body: uploadTachographFileRequestSchema,
  },
  {
    method: 'GET',
    path: '/staff/tachograph/companies/:companyId/files/:fileId',
    params: tachographFileParamsSchema,
  },
  {
    method: 'DELETE',
    path: '/staff/tachograph/companies/:companyId/files/:fileId',
    params: tachographFileParamsSchema,
  },
  // Repairs: a defect a driver found, booked for fixing, then done (which can mark the defect fixed).
  {
    method: 'POST',
    path: '/staff/maintenance/repairs',
    params: noParams,
    body: bookRepairRequestSchema,
  },
  {
    method: 'GET',
    path: '/staff/maintenance/companies/:companyId/repairs',
    params: maintenanceCompanyParamsSchema,
    query: repairsQuerySchema,
  },
  {
    method: 'POST',
    path: '/staff/maintenance/repairs/:id/done',
    params: repairParamsSchema,
    body: completeRepairRequestSchema,
  },
  { method: 'DELETE', path: '/staff/maintenance/repairs/:id', params: repairParamsSchema },
  // Invoices: draft the month's, adjust a draft, issue, mark paid or void. WagonWise admins only; core decides.
  { method: 'GET', path: '/staff/billing/invoices', params: noParams },
  {
    method: 'POST',
    path: '/staff/billing/invoices/generate',
    params: noParams,
    body: generateInvoicesRequestSchema,
  },
  { method: 'GET', path: '/staff/billing/invoices/:id', params: invoiceIdParamsSchema },
  { method: 'DELETE', path: '/staff/billing/invoices/:id', params: invoiceIdParamsSchema },
  {
    method: 'POST',
    path: '/staff/billing/invoices/:id/lines',
    params: invoiceIdParamsSchema,
    body: addInvoiceLineRequestSchema,
  },
  {
    method: 'DELETE',
    path: '/staff/billing/invoices/:id/lines/:lineId',
    params: invoiceLineParamsSchema,
  },
  { method: 'POST', path: '/staff/billing/invoices/:id/issue', params: invoiceIdParamsSchema },
  { method: 'POST', path: '/staff/billing/invoices/:id/paid', params: invoiceIdParamsSchema },
  { method: 'POST', path: '/staff/billing/invoices/:id/void', params: invoiceIdParamsSchema },
  { method: 'GET', path: '/staff/invite-codes', params: noParams },
  { method: 'POST', path: '/staff/invite-codes', params: noParams },
  {
    method: 'POST',
    path: '/staff/invite-codes/batch',
    params: noParams,
    body: createInviteCodesRequestSchema,
  },
  { method: 'GET', path: '/staff/hazard-reports', params: noParams },
  // Moderation (P2-M7.1): the queue, a decision, and a report's audit trail.
  { method: 'GET', path: '/staff/hazard-reports/moderation-queue', params: noParams },
  {
    method: 'POST',
    path: '/staff/hazard-reports/:id/moderate',
    params: hazardReportIdParamsSchema,
    body: moderateHazardRequestSchema,
  },
  {
    method: 'GET',
    path: '/staff/hazard-reports/:id/decisions',
    params: hazardReportIdParamsSchema,
  },
  { method: 'DELETE', path: '/staff/hazard-reports/:id', params: hazardReportIdParamsSchema },
  // A company's own vehicles, for "Manage fleet" (or any company, for WagonWise admins).
  {
    method: 'GET',
    path: '/staff/fleet/companies/:companyId/vehicles',
    params: fleetCompanyIdParamsSchema,
  },
  {
    method: 'POST',
    path: '/staff/fleet/companies/:companyId/vehicles',
    params: fleetCompanyIdParamsSchema,
    body: createFleetVehicleRequestSchema,
  },
  {
    method: 'PUT',
    path: '/staff/fleet/vehicles/:id',
    params: fleetVehicleIdParamsSchema,
    body: updateFleetVehicleRequestSchema,
  },
  { method: 'DELETE', path: '/staff/fleet/vehicles/:id', params: fleetVehicleIdParamsSchema },
  // Driver links and the company code (P2-M2.6): a company's own roster, for "Manage fleet".
  {
    method: 'GET',
    path: '/staff/fleet/companies/:companyId/driver-links',
    params: fleetCompanyIdParamsSchema,
  },
  {
    method: 'POST',
    path: '/staff/fleet/companies/:companyId/driver-links',
    params: fleetCompanyIdParamsSchema,
    body: inviteDriverRequestSchema,
  },
  {
    method: 'POST',
    path: '/staff/fleet/driver-links/:id/approve',
    params: driverLinkIdParamsSchema,
  },
  {
    method: 'POST',
    path: '/staff/fleet/driver-links/:id/decline',
    params: driverLinkIdParamsSchema,
  },
  {
    method: 'POST',
    path: '/staff/fleet/driver-links/:id/remove',
    params: driverLinkIdParamsSchema,
  },
  {
    method: 'PUT',
    path: '/staff/fleet/driver-links/:id/label',
    params: driverLinkIdParamsSchema,
    body: setDriverLinkLabelRequestSchema,
  },
  {
    method: 'PUT',
    path: '/staff/fleet/driver-links/:id/vehicle',
    params: driverLinkIdParamsSchema,
    body: assignDriverVehicleRequestSchema,
  },
  {
    method: 'GET',
    path: '/staff/fleet/companies/:companyId/code',
    params: fleetCompanyIdParamsSchema,
  },
  {
    method: 'POST',
    path: '/staff/fleet/companies/:companyId/code/regenerate',
    params: fleetCompanyIdParamsSchema,
  },
  // Jobs core (P2-M3) surfaced in the portal (P2-M4): list/create for a company, assign/cancel
  // for one job. Status advance/fail stay driver-app territory (M5).
  {
    method: 'GET',
    path: '/staff/jobs/companies/:companyId/jobs',
    params: jobCompanyIdParamsSchema,
  },
  {
    method: 'POST',
    path: '/staff/jobs/companies/:companyId/jobs',
    params: jobCompanyIdParamsSchema,
    body: createJobRequestSchema,
  },
  // Saved places (a farm's real gate, marked once): a company's staff see them; dispatchers edit.
  {
    method: 'GET',
    path: '/staff/places/companies/:companyId/places',
    params: placesCompanyParamsSchema,
  },
  {
    method: 'POST',
    path: '/staff/places/companies/:companyId/places',
    params: placesCompanyParamsSchema,
    body: markPlaceRequestSchema,
  },
  {
    method: 'PUT',
    path: '/staff/places/:id',
    params: placeIdParamsSchema,
    body: updatePlaceRequestSchema,
  },
  { method: 'DELETE', path: '/staff/places/:id', params: placeIdParamsSchema },
  // Three words to a spot, for the job form's stops (any signed-in staff account; core holds the key).
  {
    method: 'POST',
    path: '/staff/what3words/to-location',
    params: noParams,
    body: wordsToLocationRequestSchema,
  },
  // SOS alerts from the company's drivers, and marking one dealt with (core checks the dispatch privilege).
  { method: 'GET', path: '/staff/sos', params: noParams, query: listSosQuerySchema },
  { method: 'POST', path: '/staff/sos/:id/resolve', params: sosIdParamsSchema },
  // Public places that drivers have reported, for WagonWise staff to keep or take off the public map.
  { method: 'GET', path: '/staff/places/reported', params: noParams },
  {
    method: 'POST',
    path: '/staff/places/:id/moderate',
    params: placeIdParamsSchema,
    body: moderatePlaceRequestSchema,
  },
  // Met Office weather warnings for the banner and the live map; the same for every company.
  { method: 'GET', path: '/staff/weather/warnings', params: noParams },
  // Scotland's low emission zones, to draw on the live map (public data, the same for every company).
  { method: 'GET', path: '/staff/routing/low-emission-zones', params: noParams },
  // P2-M8: the jobs report (needs `view_reports`, which core checks).
  {
    method: 'POST',
    path: '/staff/jobs/companies/:companyId/report',
    params: jobCompanyIdParamsSchema,
    body: jobReportRequestSchema,
  },
  {
    method: 'GET',
    path: '/staff/jobs/companies/:companyId/positions',
    params: jobCompanyIdParamsSchema,
  },
  {
    method: 'GET',
    path: '/staff/jobs/companies/:companyId/etas',
    params: jobCompanyIdParamsSchema,
  },
  {
    method: 'GET',
    path: '/staff/jobs/companies/:companyId/notices',
    params: jobCompanyIdParamsSchema,
  },
  { method: 'POST', path: '/staff/jobs/:id/resend-notice', params: jobIdParamsSchema },
  { method: 'GET', path: '/staff/jobs/:id', params: jobIdParamsSchema },
  {
    method: 'POST',
    path: '/staff/jobs/:id/route-preview',
    params: jobIdParamsSchema,
    body: previewJobRouteRequestSchema,
  },
  {
    method: 'GET',
    path: '/staff/jobs/:id/proof-of-delivery',
    params: jobIdParamsSchema,
    query: proofOfDeliveryQuerySchema,
  },
  {
    method: 'GET',
    path: '/staff/jobs/:id/signature',
    params: jobIdParamsSchema,
    query: proofOfDeliveryQuerySchema,
  },
  {
    method: 'POST',
    path: '/staff/jobs/:id/assign',
    params: jobIdParamsSchema,
    body: assignJobRequestSchema,
  },
  {
    method: 'PUT',
    path: '/staff/jobs/:id/commercial',
    params: jobIdParamsSchema,
    body: setJobCommercialRequestSchema,
  },
  { method: 'POST', path: '/staff/jobs/:id/cancel', params: jobIdParamsSchema },
];

function corePath(pattern: string, params: Record<string, string>): string {
  return pattern.replace(/:(\w+)/g, (_, name: string) => encodeURIComponent(params[name] ?? ''));
}

function queryString(query: Record<string, unknown>): string {
  const parts = Object.entries(query)
    .filter(([, value]) => value !== undefined)
    .map(([key, value]) => `${encodeURIComponent(key)}=${encodeURIComponent(String(value))}`);
  return parts.length === 0 ? '' : `?${parts.join('&')}`;
}

/**
 * Same shape as `staff-routes.ts`: a valid staff token (401 without one), the contract's shape
 * checks (400, core never called), then core's answer relayed unchanged. Who may see or change
 * what is core's decision, not this BFF's (AGENTS.md rule 10).
 */
export function registerDashboardRoutes(app: FastifyInstance, deps: StaffRouteDeps): void {
  for (const forward of FORWARDS) {
    app.route({
      method: forward.method,
      url: forward.path,
      handler: async (request, reply) => {
        const token = await authenticateOrReject(request, reply, deps.staffTokenVerifier);
        if (token === undefined) return reply;
        const params = forward.params.safeParse(request.params ?? {});
        const body = forward.body?.safeParse(request.body);
        const query = forward.query?.safeParse(request.query ?? {});
        if (
          !params.success ||
          (body !== undefined && !body.success) ||
          (query !== undefined && !query.success)
        ) {
          return reply.status(400).send({ error: 'invalid_request', requestId: request.id });
        }
        const core = await deps.coreClient.request(
          forward.method,
          corePath(forward.path, params.data) + (query?.success ? queryString(query.data) : ''),
          request.id,
          {
            authorization: `Bearer ${token}`,
            ...(body === undefined ? {} : { body: body.data }),
          },
        );
        return reply.status(core.status).send(core.body);
      },
    });
  }
}
