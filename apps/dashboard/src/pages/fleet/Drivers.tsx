import { ErrorNotice } from '../../components/ErrorNotice';
import { useFormTracking } from '../../hooks/use-form-tracking';
import { inviteDriverProblems } from '../../lib/portal-forms';
import { useConfirm, useNotify } from '../../components/feedback-context';
import type {
  AssignDriverVehicleRequest,
  DriverLinkDto,
  FleetVehicleDto,
} from '@wagonwise/contracts/fleet';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState, type ReactNode } from 'react';
import * as companiesApi from '../../api/companies';
import * as fleetApi from '../../api/fleet';
import { DataTable, type Column } from '../../components/DataTable';
import { FieldError } from '../../components/FieldError';
import { driverDisplayName, driverSubtext } from '../../lib/driver-name';
import {
  coverProblem,
  lastCoverDay,
  ukToday,
  noRegularVehicle,
  vehicleName,
  vehicleSummary,
} from '../../lib/driver-vehicle';
import { identifierError } from '../../lib/forms';
import { holds, isPlatform } from '../../state/access';
import { useStaffAuthStore } from '../../state/staff-auth-store';
import { useWorkingCompany } from '../../state/working-company-store';

const COMPANIES_KEY = ['companies'] as const;

/** A company's own roster of drivers (P2-M2.6, following P2-M2's driver links). Two ways in:
 *  staff invite someone by phone or email, or a driver asks with the company's reusable code —
 *  either way, nothing is granted until staff approve it here. WagonWise admins pick which
 *  company to view; a company's own staff with "Manage vehicles & drivers" only ever see and
 *  manage their own (core enforces that regardless of what this page offers). */
export function Drivers() {
  const me = useStaffAuthStore((s) => s.session?.staff);
  const withAccessToken = useStaffAuthStore((s) => s.withAccessToken);
  const everyCompany = isPlatform(me);
  const canManage = holds(me, 'manage_fleet');
  const queryClient = useQueryClient();

  const companies = useQuery({
    queryKey: COMPANIES_KEY,
    queryFn: () => withAccessToken((token) => companiesApi.listCompanies(token)),
    enabled: everyCompany,
  });

  const [pickedCompanyId, setSelectedCompanyId] = useWorkingCompany();
  const selectedCompanyId = pickedCompanyId === '' ? undefined : pickedCompanyId;
  const companyId = everyCompany ? selectedCompanyId : me?.companyId;
  const linksKey = ['driver-links', companyId] as const;
  const codeKey = ['company-code', companyId] as const;

  const links = useQuery({
    queryKey: linksKey,
    queryFn: () => withAccessToken((token) => fleetApi.listDriverLinks(token, companyId as string)),
    enabled: canManage && companyId !== undefined,
  });

  const vehicles = useQuery({
    queryKey: ['fleet-vehicles', companyId],
    queryFn: () =>
      withAccessToken((token) => fleetApi.listFleetVehicles(token, companyId as string)),
    enabled: canManage && companyId !== undefined,
  });

  const code = useQuery({
    queryKey: codeKey,
    queryFn: () => withAccessToken((token) => fleetApi.getCompanyCode(token, companyId as string)),
    enabled: canManage && companyId !== undefined,
  });

  const refreshLinks = () => void queryClient.invalidateQueries({ queryKey: linksKey });

  const track = useFormTracking('invite_driver');
  const [identifier, setIdentifier] = useState('');
  const [showIdentifierError, setShowIdentifierError] = useState(false);
  const driverError = identifierError(identifier);
  const notify = useNotify();
  const invite = useMutation({
    mutationFn: (who: string) =>
      withAccessToken((token) =>
        fleetApi.inviteDriver(token, companyId as string, { identifier: who.trim() }),
      ),
    onError: (error) => track.failed(error),
    onSuccess: () => {
      track.sent();
      notify('Invitation sent');
      setIdentifier('');
      refreshLinks();
    },
  });

  const approve = useMutation({
    mutationFn: (id: string) => withAccessToken((token) => fleetApi.approveDriverLink(token, id)),
    onSuccess: () => {
      refreshLinks();
      notify('Driver approved');
    },
  });
  const decline = useMutation({
    mutationFn: (id: string) => withAccessToken((token) => fleetApi.declineDriverLink(token, id)),
    onSuccess: () => {
      refreshLinks();
      notify('Request declined');
    },
  });
  const ask = useConfirm();
  const remove = useMutation({
    mutationFn: (id: string) => withAccessToken((token) => fleetApi.removeDriverLink(token, id)),
    onSuccess: refreshLinks,
  });

  const rename = useMutation({
    mutationFn: (input: { id: string; label: string }) =>
      withAccessToken((token) => fleetApi.setDriverLinkLabel(token, input.id, input.label)),
    onSuccess: () => {
      refreshLinks();
      notify('Driver name saved');
    },
  });

  const assign = useMutation({
    mutationFn: (input: { id: string; vehicles: AssignDriverVehicleRequest }) =>
      withAccessToken((token) => fleetApi.assignDriverVehicle(token, input.id, input.vehicles)),
    onSuccess: () => {
      refreshLinks();
      notify('Vehicle saved');
    },
  });

  const regenerateCode = useMutation({
    mutationFn: () =>
      withAccessToken((token) => fleetApi.regenerateCompanyCode(token, companyId as string)),
    onSuccess: (newCode) => queryClient.setQueryData(codeKey, newCode),
  });

  if (!canManage) {
    return (
      <div>
        <h1>Drivers</h1>
        <p>
          You don't have permission to manage drivers. Ask someone at your company with the "Manage
          users" privilege to give you "Manage vehicles & drivers".
        </p>
      </div>
    );
  }

  const error =
    companies.error ??
    links.error ??
    code.error ??
    invite.error ??
    approve.error ??
    decline.error ??
    remove.error ??
    rename.error ??
    assign.error ??
    vehicles.error ??
    regenerateCode.error;

  const requested = links.data?.filter((l) => l.status === 'requested') ?? [];
  const invited = links.data?.filter((l) => l.status === 'invited') ?? [];
  const active = links.data?.filter((l) => l.status === 'active') ?? [];

  // An owner or dispatcher who also drives. Their staff sign-in and their driver sign-in are
  // separate accounts, matched by email: this finds the driver link made for their own email.
  const myEmail = me?.kind === 'fleet' ? me.email.trim().toLowerCase() : undefined;
  const myLink =
    myEmail === undefined
      ? undefined
      : links.data?.find(
          (l) =>
            (l.invitedIdentifier ?? l.driverIdentifier ?? '').toLowerCase() === myEmail &&
            (l.status === 'invited' || l.status === 'requested' || l.status === 'active'),
        );

  return (
    <div>
      <h1>Drivers</h1>
      <p className="text-muted">Who drives for your company.</p>

      {everyCompany && (
        <div className="mb-16">
          <label>
            Company:{' '}
            <select
              value={selectedCompanyId ?? ''}
              onChange={(e) => setSelectedCompanyId(e.target.value)}
            >
              <option value="">— choose a company —</option>
              {companies.data?.map((company) => (
                <option key={company.id} value={company.id}>
                  {company.name}
                </option>
              ))}
            </select>
          </label>
        </div>
      )}

      {error !== null && <ErrorNotice error={error} />}

      {companyId === undefined ? (
        <p className="text-muted">
          {everyCompany ? 'Choose a company above.' : 'No company assigned to your account.'}
        </p>
      ) : (
        <>
          {/* What needs a person comes first, then the drivers; adding people is occasional, so it folds away. */}
          {requested.length > 0 && (
            <DriverLinksSection
              title="Pending requests"
              empty="No one is asking to join right now."
              links={requested}
              renderActions={(link) => (
                <>
                  <button
                    className="btn-confirm"
                    onClick={() => approve.mutate(link.id)}
                    disabled={approve.isPending}
                  >
                    Approve
                  </button>{' '}
                  <button
                    className="btn-danger"
                    onClick={() => decline.mutate(link.id)}
                    disabled={decline.isPending}
                  >
                    Reject
                  </button>
                </>
              )}
            />
          )}

          <DriverLinksSection
            title="Active drivers"
            empty="No drivers yet. Add some below."
            links={active}
            onRename={(id, label) => rename.mutateAsync({ id, label }).then(() => undefined)}
            vehicles={vehicles.data}
            onAssign={(id, request) =>
              assign.mutateAsync({ id, vehicles: request }).then(() => undefined)
            }
            renderActions={(link) => (
              <button
                className="btn-danger"
                onClick={() => {
                  void ask({
                    message: 'Remove this driver from your company?',
                    confirmLabel: 'Remove driver',
                  }).then((ok) => {
                    if (ok) remove.mutate(link.id, { onSuccess: () => notify('Driver removed') });
                  });
                }}
                disabled={remove.isPending}
              >
                Remove
              </button>
            )}
          />

          {invited.length > 0 && (
            <DriverLinksSection
              title="Pending invitations"
              empty="No open invitations."
              links={invited}
              renderActions={(link) => (
                <button
                  className="btn-danger"
                  onClick={() => decline.mutate(link.id)}
                  disabled={decline.isPending}
                >
                  Cancel
                </button>
              )}
            />
          )}

          <details className="card add-drivers" open={active.length === 0}>
            <summary>Add drivers</summary>
            <section className="mb-24">
              <h2>Join code</h2>
              <p className="text-muted">
                Give this to a driver to ask to join. It never admits anyone by itself — every
                request still needs approval under Pending requests above.
              </p>
              <p style={{ fontSize: 24, fontFamily: 'monospace' }}>
                {code.isPending ? 'Loading…' : code.data}
              </p>
              <button
                className="btn-caution"
                onClick={() => {
                  void ask({
                    message:
                      'Make a new code? The old one will stop working for anyone who hasn’t used it yet.',
                    confirmLabel: 'Make a new code',
                    tone: 'caution',
                  }).then((ok) => {
                    if (ok) {
                      regenerateCode.mutate(undefined, {
                        onSuccess: () => notify('New join code made'),
                      });
                    }
                  });
                }}
                disabled={regenerateCode.isPending}
              >
                {regenerateCode.isPending ? 'Regenerating…' : 'Regenerate code'}
              </button>
            </section>

            {myEmail !== undefined && (
              <section className="mb-24">
                <h2>Do you drive too?</h2>
                {myLink === undefined ? (
                  <>
                    <p className="text-muted mt-0">
                      Sends an invitation to your own email ({myEmail}) so you can be given jobs
                      like any other driver. Then open the WagonWise driver app, sign in with that
                      email and accept under Settings, My companies. If you have not used the app
                      before, you will need an invite code from WagonWise for your first sign-in.
                    </p>
                    <button
                      type="button"
                      onClick={() => invite.mutate(myEmail)}
                      disabled={invite.isPending}
                    >
                      {invite.isPending ? 'Sending…' : 'Add me as a driver'}
                    </button>
                  </>
                ) : myLink.status === 'active' ? (
                  <p className="m-0">
                    You are set up as a driver here. You will show as "(you)" when assigning jobs.
                  </p>
                ) : myLink.status === 'invited' ? (
                  <p className="m-0">
                    Invitation sent to {myEmail}. Open the driver app, sign in with that email and
                    accept it under Settings, My companies.
                  </p>
                ) : (
                  <p className="m-0">
                    You have asked to join as a driver. Approve your own request under Pending
                    requests above.
                  </p>
                )}
              </section>
            )}

            <section className="mb-24">
              <h2>Invite a driver</h2>
              <form
                onChange={track.touched}
                onSubmit={(e) => {
                  e.preventDefault();
                  if (driverError !== undefined) {
                    track.problems(inviteDriverProblems(identifier, true));
                    setShowIdentifierError(true);
                    return;
                  }
                  invite.mutate(identifier);
                }}
                noValidate
                style={{ display: 'flex', gap: 8, alignItems: 'flex-start' }}
              >
                <div className="field">
                  <input
                    value={identifier}
                    onChange={(e) => setIdentifier(e.target.value)}
                    placeholder="Phone number or email"
                    aria-label="Driver's phone number or email"
                    aria-invalid={showIdentifierError && driverError !== undefined}
                    aria-describedby="driver-identifier-error"
                    style={{ width: 260 }}
                  />
                  <FieldError
                    id="driver-identifier-error"
                    message={showIdentifierError ? driverError : undefined}
                  />
                </div>
                <button type="submit" disabled={invite.isPending}>
                  {invite.isPending ? 'Inviting…' : 'Invite'}
                </button>
              </form>
            </section>
          </details>
        </>
      )}
    </div>
  );
}

function whoText(link: DriverLinkDto): string {
  const sub = driverSubtext(link);
  return sub === undefined ? driverDisplayName(link) : `${driverDisplayName(link)} (${sub})`;
}

/** The name the company's staff see for a driver, with a box to change it. Blank goes back to the driver's own name
 *  (or their sign-in if they have not given one). */
function NameCell(props: {
  link: DriverLinkDto;
  onRename: (id: string, label: string) => Promise<void>;
}) {
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const sub = driverSubtext(props.link);

  if (!editing) {
    return (
      <span>
        <strong>{driverDisplayName(props.link)}</strong>
        {sub !== undefined && <span className="muted"> ({sub})</span>}{' '}
        <button
          type="button"
          className="secondary"
          onClick={() => {
            setText(props.link.label ?? '');
            setEditing(true);
          }}
        >
          Rename
        </button>
      </span>
    );
  }
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        setBusy(true);
        void props
          .onRename(props.link.id, text)
          .then(() => setEditing(false))
          .finally(() => setBusy(false));
      }}
    >
      <input
        value={text}
        onChange={(event) => setText(event.target.value)}
        placeholder={props.link.driverName ?? props.link.driverIdentifier ?? 'Name'}
        aria-label={`Name your team sees for ${whoText(props.link)}`}
        maxLength={60}
        style={{ width: 200 }}
      />{' '}
      <button type="submit" disabled={busy}>
        {busy ? 'Saving…' : 'Save'}
      </button>{' '}
      <button type="button" className="secondary" onClick={() => setEditing(false)}>
        Cancel
      </button>
    </form>
  );
}

/**
 * The vehicle a driver takes out when they have no job: the regular one the firm gives them, and a temporary cover (a spare, or a
 * hire while theirs is fixed) with its last day, after which they are back on the regular one without anyone changing it. A driver on
 * a job takes that job's vehicle, and a firm with one vehicle needs none given.
 */
function VehicleCell(props: {
  link: DriverLinkDto;
  vehicles: readonly FleetVehicleDto[];
  onSave: (id: string, request: AssignDriverVehicleRequest) => Promise<void>;
}) {
  const today = ukToday();
  const summary = vehicleSummary(props.link, props.vehicles, today);
  const noRegular = noRegularVehicle(props.vehicles.length);
  const [editing, setEditing] = useState(false);
  const [usual, setUsual] = useState('');
  const [cover, setCover] = useState('');
  const [until, setUntil] = useState('');
  const [busy, setBusy] = useState(false);
  const problem = coverProblem(cover, until, today);
  const options = props.vehicles.map((v) => (
    <option key={v.id} value={v.id}>
      {vehicleName(props.vehicles, v.id)}
    </option>
  ));

  if (!editing) {
    return (
      <span>
        {summary.regular ?? (
          <span className={noRegular.warning ? 'text-warning' : 'text-muted'}>
            {noRegular.text}
          </span>
        )}
        {summary.cover !== undefined && (
          <>
            <br />
            <small className="text-muted">Cover: {summary.cover}</small>
          </>
        )}{' '}
        <button
          type="button"
          className="secondary"
          onClick={() => {
            const covering = summary.cover !== undefined;
            setUsual(props.link.usualVehicleId ?? '');
            setCover(covering ? (props.link.coverVehicleId ?? '') : '');
            setUntil(covering ? (props.link.coverUntil ?? '') : '');
            setEditing(true);
          }}
        >
          Change
        </button>
      </span>
    );
  }
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        if (problem !== undefined) return;
        setBusy(true);
        void props
          .onSave(props.link.id, {
            usualVehicleId: usual === '' ? null : usual,
            cover: cover === '' ? null : { vehicleId: cover, until },
          })
          .then(() => setEditing(false))
          .finally(() => setBusy(false));
      }}
    >
      <label className="block">
        Regular vehicle{' '}
        <select value={usual} onChange={(e) => setUsual(e.target.value)}>
          <option value="">None given</option>
          {options}
        </select>
      </label>
      <label className="block mt-8">
        Temporary cover{' '}
        <select value={cover} onChange={(e) => setCover(e.target.value)}>
          <option value="">None</option>
          {options}
        </select>
      </label>
      {cover !== '' && (
        <label className="block mt-8">
          Last day of the cover{' '}
          <input
            type="date"
            aria-describedby={`cover-problem-${props.link.id}`}
            value={until}
            min={today}
            max={lastCoverDay(today)}
            onChange={(e) => setUntil(e.target.value)}
          />
        </label>
      )}
      <FieldError id={`cover-problem-${props.link.id}`} message={problem} />
      <div className="mt-8">
        <button type="submit" disabled={busy || problem !== undefined}>
          {busy ? 'Saving…' : 'Save'}
        </button>{' '}
        <button type="button" className="secondary" onClick={() => setEditing(false)}>
          Cancel
        </button>
      </div>
    </form>
  );
}

function DriverLinksSection(props: {
  title: string;
  empty: string;
  links: readonly DriverLinkDto[];
  renderActions: (link: DriverLinkDto) => ReactNode;
  /** Offered for drivers who have joined, so a company can name them. */
  onRename?: (id: string, label: string) => Promise<void>;
  /** With the company's vehicles, for drivers who have joined: the vehicle each takes out when they have no job. */
  vehicles?: readonly FleetVehicleDto[] | undefined;
  onAssign?: (id: string, request: AssignDriverVehicleRequest) => Promise<void>;
}) {
  const { onRename, onAssign, vehicles } = props;
  const columns: Column<DriverLinkDto>[] = [
    {
      key: 'who',
      header: 'Who',
      sortValue: (link) => whoText(link),
      cell: (link) =>
        onRename === undefined ? whoText(link) : <NameCell link={link} onRename={onRename} />,
    },
    ...(onAssign === undefined || vehicles === undefined
      ? []
      : [
          {
            key: 'vehicle',
            header: 'Vehicle',
            sortValue: (link: DriverLinkDto) =>
              vehicleSummary(link, vehicles, ukToday()).regular ?? '',
            cell: (link: DriverLinkDto) => (
              <VehicleCell link={link} vehicles={vehicles} onSave={onAssign} />
            ),
          } satisfies Column<DriverLinkDto>,
        ]),
    {
      key: 'since',
      header: 'Since',
      sortValue: (link) => link.createdAt,
      cell: (link) => new Date(link.createdAt).toLocaleDateString('en-GB'),
    },
    { key: 'actions', header: '', align: 'right', cell: (link) => props.renderActions(link) },
  ];

  return (
    <section className="mb-24">
      <h2>{props.title}</h2>
      <DataTable
        columns={columns}
        rows={props.links}
        rowKey={(link) => link.id}
        searchText={props.links.length > 10 ? (link) => whoText(link) : undefined}
        emptyText={props.empty}
        maxHeight={420}
      />
    </section>
  );
}
