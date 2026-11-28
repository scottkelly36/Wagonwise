import {
  tachographKindSchema,
  type TachographCardInfo,
  type TachographFileRow,
  type TachographKind,
} from '@wagonwise/contracts/tachograph';
import { useQuery } from '@tanstack/react-query';
import { Link, useParams } from 'react-router-dom';
import * as fleetApi from '../../api/fleet';
import * as tachographApi from '../../api/tachograph';
import { Badge, type BadgeTone } from '../../components/Badge';
import { DataTable, type Column } from '../../components/DataTable';
import { ErrorNotice } from '../../components/ErrorNotice';
import { Loading } from '../../components/Loading';
import { driverDisplayName } from '../../lib/driver-name';
import { ukToday } from '../../lib/money';
import {
  activityText,
  cardFlags,
  cardFlagText,
  coverage,
  dayText,
  dueText,
  gapText,
  sizeText,
  STATE_LABELS,
} from '../../lib/tachograph';
import { downloadStatus } from '@wagonwise/contracts/tachograph';
import { holds, isPlatform } from '../../state/access';
import { useStaffAuthStore } from '../../state/staff-auth-store';
import { useWorkingCompany } from '../../state/working-company-store';
import { staffErrorMessage } from '../staff/messages';
import { ActivityDays } from './ActivityDays';
import { HISTORY_KEY, useTachographFileActions } from './tachograph-file-actions';

const TONES = { overdue: 'danger', due_soon: 'warning', no_file: 'neutral', ok: 'ok' } as const;
const KIND_LABELS: Record<TachographKind, string> = {
  driver_card: 'Driver card',
  vehicle_unit: 'Vehicle unit',
};

/**
 * One driver's (or one vehicle's) tachograph files: every file held, newest download first, where the next download stands, and for a
 * driver card what the files cover between them and any days none of them has. It works from the files sent to WagonWise, and from
 * what each card file says about itself: not the legal record.
 */
export function TachographHistory() {
  const params = useParams();
  const kind = tachographKindSchema.safeParse(params.kind);
  const subjectId = params.subjectId;
  const me = useStaffAuthStore((s) => s.session?.staff);
  const withAccessToken = useStaffAuthStore((s) => s.withAccessToken);
  const everyCompany = isPlatform(me);
  const canManage = holds(me, 'manage_fleet');
  const [selectedCompanyId] = useWorkingCompany();
  const companyId = everyCompany ? selectedCompanyId || undefined : me?.companyId;
  const enabled = canManage && companyId !== undefined && kind.success && subjectId !== undefined;
  const { download, remove, confirmRemove } = useTachographFileActions(companyId);

  const history = useQuery({
    queryKey: [HISTORY_KEY, companyId, kind.data, subjectId],
    queryFn: () =>
      withAccessToken((token) =>
        tachographApi.listTachographHistory(
          token,
          companyId as string,
          kind.data as TachographKind,
          subjectId as string,
        ),
      ),
    enabled,
  });
  const links = useQuery({
    queryKey: ['driver-links', companyId],
    queryFn: () => withAccessToken((token) => fleetApi.listDriverLinks(token, companyId as string)),
    enabled: enabled && kind.data === 'driver_card',
  });
  const vehicles = useQuery({
    queryKey: ['fleet-vehicles', companyId],
    queryFn: () =>
      withAccessToken((token) => fleetApi.listFleetVehicles(token, companyId as string)),
    enabled: enabled && kind.data === 'vehicle_unit',
  });

  if (!canManage) {
    return (
      <div>
        <h1>Tachograph files</h1>
        <p>You need the &ldquo;Manage vehicles &amp; drivers&rdquo; permission to see these.</p>
      </div>
    );
  }
  if (!kind.success || subjectId === undefined) {
    return (
      <div>
        <p>
          <Link to="/fleet/tachograph">Back to tachograph files</Link>
        </p>
        <h1>Tachograph files</h1>
        <p>That is not a driver or a vehicle.</p>
      </div>
    );
  }

  const name =
    kind.data === 'driver_card'
      ? (() => {
          const link = (links.data ?? []).find((l) => l.driverId === subjectId);
          return link === undefined ? undefined : driverDisplayName(link);
        })()
      : (() => {
          const v = (vehicles.data ?? []).find((x) => x.id === subjectId);
          return v === undefined
            ? undefined
            : v.registration === undefined
              ? v.name
              : `${v.name} (${v.registration})`;
        })();
  const today = ukToday();
  const files = history.data?.files ?? [];
  const latest = files[0];
  const status = downloadStatus(kind.data, latest?.downloadedOn, today);
  const covered = kind.data === 'driver_card' ? coverage(files) : undefined;
  const card: TachographCardInfo | undefined = files.find((f) => f.card !== undefined)?.card;
  const flags = kind.data === 'driver_card' ? cardFlags(name ?? '', latest?.card, today) : [];

  const columns: Column<TachographFileRow>[] = [
    {
      key: 'on',
      header: 'Downloaded',
      sortValue: (f) => f.downloadedOn,
      cell: (f) => dayText(f.downloadedOn),
    },
    {
      key: 'file',
      header: 'File',
      sortValue: (f) => f.fileName,
      cell: (f) => (
        <>
          {f.fileName} <span className="text-muted">{sizeText(f.sizeBytes)}</span>
        </>
      ),
    },
    ...(kind.data === 'driver_card'
      ? [
          {
            key: 'covers',
            header: 'Records in the file',
            sortValue: (f: TachographFileRow) => f.activity?.to ?? '',
            cell: (f: TachographFileRow) =>
              f.activity === undefined ? '—' : activityText(f.activity),
          },
        ]
      : []),
    {
      key: 'from',
      header: 'Sent',
      sortValue: (f) => f.receivedAt,
      cell: (f) =>
        `${dayText(f.receivedAt.slice(0, 10))}, ${f.source === 'driver_app' ? 'from the driver app' : 'uploaded here'}`,
    },
    {
      key: 'actions',
      header: '',
      align: 'right',
      cell: (f) => (
        <span className="flex gap-8">
          <button type="button" onClick={() => download.mutate(f)}>
            Download
          </button>
          <button type="button" className="btn-caution" onClick={() => confirmRemove(f)}>
            Delete
          </button>
        </span>
      ),
    },
  ];

  return (
    <div>
      <p>
        <Link to="/fleet/tachograph">Back to tachograph files</Link>
      </p>
      <h1>{name ?? KIND_LABELS[kind.data]}</h1>
      <p className="text-muted">
        {KIND_LABELS[kind.data]}: every file WagonWise holds for it, newest download first. This is
        what has been sent here; a download made and not uploaded does not appear.
      </p>

      {(history.isError || links.isError || vehicles.isError) && (
        <ErrorNotice error={history.error ?? links.error ?? vehicles.error} />
      )}
      {download.isError && <p className="text-danger">{staffErrorMessage(download.error)}</p>}
      {remove.isError && <p className="text-danger">{staffErrorMessage(remove.error)}</p>}
      {history.isPending ? (
        <Loading />
      ) : (
        <>
          <section className="box mb-16" aria-labelledby="history-standing">
            <h2 id="history-standing">Where it stands</h2>
            <p>
              <Badge
                tone={TONES[status.state] as BadgeTone}
                {...(status.state === 'overdue'
                  ? { icon: 'stop' as const }
                  : status.state === 'due_soon'
                    ? { icon: 'warning' as const }
                    : {})}
              >
                {STATE_LABELS[status.state]}
              </Badge>{' '}
              {latest === undefined
                ? 'No file has been sent yet.'
                : `Latest download ${dayText(latest.downloadedOn)}. ${dueText(status)}.`}
            </p>
            {card !== undefined && (
              <p className="text-muted" data-testid="history-card">
                Card in the latest file that read: {card.holderName}, {card.cardNumber}, runs out{' '}
                {dayText(card.expiresOn)}.
                {flags.map((flag) => (
                  <span key={flag}>
                    {' '}
                    <Badge tone="warning" icon="warning">
                      {cardFlagText(flag, card, today)}
                    </Badge>
                  </span>
                ))}
              </p>
            )}
          </section>

          {kind.data === 'driver_card' && (
            <section className="box mb-16" aria-labelledby="history-cover">
              <h2 id="history-cover">What the files cover</h2>
              {covered === undefined ? (
                <p className="text-muted" data-testid="history-cover">
                  {files.length === 0
                    ? 'No file has been sent yet.'
                    : 'None of the files here read for their dates, so nothing can be said about the days they cover. They are kept as they were sent.'}
                </p>
              ) : (
                <>
                  <p data-testid="history-cover">
                    Between them the files have records from {dayText(covered.from)} to{' '}
                    {dayText(covered.to)}.{' '}
                    {covered.gaps.length === 0 ? (
                      <strong>No days in between are missing from them.</strong>
                    ) : (
                      <strong>
                        {covered.gaps.length === 1
                          ? 'One run of days in between is missing from them:'
                          : `${covered.gaps.length} runs of days in between are missing from them:`}
                      </strong>
                    )}
                  </p>
                  {covered.gaps.length > 0 && (
                    <ul data-testid="history-gaps">
                      {covered.gaps.map((gap) => (
                        <li key={gap.from}>{gapText(gap)}</li>
                      ))}
                    </ul>
                  )}
                  {covered.unread > 0 && (
                    <p className="text-muted">
                      {covered.unread === 1
                        ? '1 file did not read for its dates and is left out of this.'
                        : `${covered.unread} files did not read for their dates and are left out of this.`}
                    </p>
                  )}
                  <p className="text-muted">
                    A card file has a record for every day, a day off included, so a missing run
                    means no file here covers those days: a download that was not sent, or a file
                    deleted. This is from the card files, not the legal record.
                  </p>
                </>
              )}
            </section>
          )}

          {kind.data === 'driver_card' && covered !== undefined && companyId !== undefined && (
            <ActivityDays
              companyId={companyId}
              driverId={subjectId}
              covered={{ from: covered.from, to: covered.to }}
            />
          )}

          <h2>Files</h2>
          <DataTable
            columns={columns}
            rows={files}
            rowKey={(f) => f.id}
            emptyText="No files yet."
          />
        </>
      )}
    </div>
  );
}
