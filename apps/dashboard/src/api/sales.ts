import {
  addEntryResponseSchema,
  importResponseSchema,
  prospectSchema,
  salesEmailStatusSchema,
  salesResponseSchema,
  sendEmailResponseSchema,
  type AddEntryRequest,
  type AddEntryResponse,
  type CreateProspectRequest,
  type ImportResponse,
  type ImportRow,
  type ProspectDto,
  type SalesEmailStatus,
  type SalesResponse,
  type SendEmailRequest,
  type SendEmailResponse,
  type UpdateProspectRequest,
} from '@wagonwise/contracts/sales';

import { ApiError } from './errors';
import { requestJson, throwUnlessSuccess } from './http';

const bearer = (accessToken: string) => ({ authorization: `Bearer ${accessToken}` });

export async function getSales(accessToken: string): Promise<SalesResponse> {
  const { status, json } = await requestJson('GET', '/staff/sales', bearer(accessToken));
  throwUnlessSuccess(status, json, [200]);
  return salesResponseSchema.parse(json);
}

export async function createProspect(
  accessToken: string,
  request: CreateProspectRequest,
): Promise<ProspectDto> {
  const { status, json } = await requestJson('POST', '/staff/sales/prospects', {
    ...bearer(accessToken),
    body: request,
  });
  throwUnlessSuccess(status, json, [201]);
  return prospectSchema.parse(json);
}

export async function updateProspect(
  accessToken: string,
  id: string,
  request: UpdateProspectRequest,
): Promise<ProspectDto> {
  const { status, json } = await requestJson('PUT', `/staff/sales/prospects/${id}`, {
    ...bearer(accessToken),
    body: request,
  });
  throwUnlessSuccess(status, json, [200]);
  return prospectSchema.parse(json);
}

export async function deleteProspect(accessToken: string, id: string): Promise<void> {
  const { status, json } = await requestJson(
    'DELETE',
    `/staff/sales/prospects/${id}`,
    bearer(accessToken),
  );
  throwUnlessSuccess(status, json, [204]);
}

export async function addEntry(
  accessToken: string,
  prospectId: string,
  request: AddEntryRequest,
): Promise<AddEntryResponse> {
  const { status, json } = await requestJson(
    'POST',
    `/staff/sales/prospects/${prospectId}/entries`,
    {
      ...bearer(accessToken),
      body: request,
    },
  );
  throwUnlessSuccess(status, json, [201]);
  return addEntryResponseSchema.parse(json);
}

export async function deleteEntry(accessToken: string, id: string): Promise<void> {
  const { status, json } = await requestJson(
    'DELETE',
    `/staff/sales/entries/${id}`,
    bearer(accessToken),
  );
  throwUnlessSuccess(status, json, [204]);
}

export async function importProspects(
  accessToken: string,
  rows: ImportRow[],
): Promise<ImportResponse> {
  const { status, json } = await requestJson('POST', '/staff/sales/import', {
    ...bearer(accessToken),
    body: { rows },
  });
  throwUnlessSuccess(status, json, [200]);
  return importResponseSchema.parse(json);
}

export async function getEmailStatus(accessToken: string): Promise<SalesEmailStatus> {
  const { status, json } = await requestJson(
    'GET',
    '/staff/sales/email-status',
    bearer(accessToken),
  );
  throwUnlessSuccess(status, json, [200]);
  return salesEmailStatusSchema.parse(json);
}

/** Core said no to an email, with the rule behind it (`reason` for a firm that may not be emailed, `field` for the words). */
export class SendEmailRefused extends ApiError {
  readonly detail: string | undefined;

  constructor(tag: string, status: number, detail: string | undefined) {
    super(tag, status);
    this.detail = detail;
  }
}

/** Sends one email to the firm's saved mailbox from WagonWise's Zoho mailbox. Core checks every rule; this only asks. */
export async function sendEmail(
  accessToken: string,
  prospectId: string,
  request: SendEmailRequest,
): Promise<SendEmailResponse> {
  const { status, json } = await requestJson(
    'POST',
    `/staff/sales/prospects/${prospectId}/send-email`,
    { ...bearer(accessToken), body: request },
  );
  if (status !== 200) {
    const body = json as { tag?: string; reason?: string; field?: string } | undefined;
    throw new SendEmailRefused(body?.tag ?? 'UnknownError', status, body?.reason ?? body?.field);
  }
  return sendEmailResponseSchema.parse(json);
}
