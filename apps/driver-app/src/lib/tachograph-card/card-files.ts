/**
 * The files of a tachograph driver card that a download copies, in the order they are read and written. Every card has the
 * first-generation application; newer ones also have the second-generation application, with its own copy of the files and more.
 * The first-generation sizes come from the card's counters (as the open-source parsers and the Cardpeek script do it); the
 * second-generation files are read to their end, so their sizes are not worked out here. Sources: docs/tachograph-card-reader.md.
 */

export interface AppIdentification {
  /** 1 for a driver card. */
  readonly cardType: number;
  readonly eventsPerType: number;
  readonly faultsPerType: number;
  /** The length of the driver activity data's cyclic buffer, in bytes. */
  readonly activityStructureLength: number;
  readonly vehicleRecords: number;
  readonly placeRecords: number;
}

/** The ten bytes of EF_Application_Identification: type, structure version, then the counters that set the other files' sizes. */
export function parseAppIdentification(bytes: Uint8Array): AppIdentification | undefined {
  if (bytes.length < 10) return undefined;
  return {
    cardType: bytes[0] as number,
    eventsPerType: bytes[3] as number,
    faultsPerType: bytes[4] as number,
    activityStructureLength: ((bytes[5] as number) << 8) | (bytes[6] as number),
    vehicleRecords: ((bytes[7] as number) << 8) | (bytes[8] as number),
    placeRecords: bytes[9] as number,
  };
}

/** What a file that does not depend on the counters is given to size itself from, before they have been read. */
export const NO_APPLICATION_YET: AppIdentification = {
  cardType: 0,
  eventsPerType: 0,
  faultsPerType: 0,
  activityStructureLength: 0,
  vehicleRecords: 0,
  placeRecords: 0,
};

export const FID = {
  ICC: 0x0002,
  IC: 0x0005,
  APPLICATION_IDENTIFICATION: 0x0501,
  EVENTS_DATA: 0x0502,
  FAULTS_DATA: 0x0503,
  DRIVER_ACTIVITY_DATA: 0x0504,
  VEHICLES_USED: 0x0505,
  PLACES: 0x0506,
  CURRENT_USAGE: 0x0507,
  CONTROL_ACTIVITY_DATA: 0x0508,
  CARD_DOWNLOAD: 0x050e,
  IDENTIFICATION: 0x0520,
  DRIVING_LICENCE_INFO: 0x0521,
  SPECIFIC_CONDITIONS: 0x0522,
  CARD_CERTIFICATE: 0xc100,
  CA_CERTIFICATE: 0xc108,
  // Second generation only. C100 there is the card's authentication certificate; C101 is the one it signs with.
  CARD_SIGN_CERTIFICATE: 0xc101,
  LINK_CERTIFICATE: 0xc109,
  VEHICLE_UNITS_USED: 0x0523,
  GNSS_PLACES: 0x0524,
  // Added by the 2021 amendment; only on "version 2" second-generation cards.
  APPLICATION_IDENTIFICATION_V2: 0x0525,
  PLACES_AUTHENTICATION: 0x0526,
  GNSS_PLACES_AUTHENTICATION: 0x0527,
  BORDER_CROSSINGS: 0x0528,
  LOAD_UNLOAD_OPERATIONS: 0x0529,
  LOAD_TYPE_ENTRIES: 0x0530,
} as const;

export interface CardFileSpec {
  readonly fid: number;
  readonly name: string;
  /** Whether the card signs this file (a hash, then a signature, is asked for and kept after the data). */
  readonly signed: boolean;
  /** Whether a card without the file is still a good download. */
  readonly optional: boolean;
  /** The file's size in bytes. Some depend on the counters in EF_Application_Identification, read first. */
  readonly size: (app: AppIdentification) => number;
}

const fixed = (n: number) => (): number => n;

/** Read before the tachograph application is selected: they sit at the top of the card. */
export const ROOT_FILES: readonly CardFileSpec[] = [
  { fid: FID.ICC, name: 'Card identification', signed: false, optional: false, size: fixed(25) },
  { fid: FID.IC, name: 'Chip identification', signed: false, optional: false, size: fixed(8) },
];

/** EF_Application_Identification is read first within the application: its counters size the files after it. */
export const APPLICATION_IDENTIFICATION: CardFileSpec = {
  fid: FID.APPLICATION_IDENTIFICATION,
  name: 'Application identification',
  signed: true,
  optional: false,
  size: fixed(10),
};

/** The rest of the application, in the order they are written. */
export const APPLICATION_FILES: readonly CardFileSpec[] = [
  {
    fid: FID.CARD_CERTIFICATE,
    name: 'Card certificate',
    signed: false,
    optional: false,
    size: fixed(194),
  },
  {
    fid: FID.CA_CERTIFICATE,
    name: 'Authority certificate',
    signed: false,
    optional: false,
    size: fixed(194),
  },
  {
    fid: FID.IDENTIFICATION,
    name: 'Card and holder details',
    signed: true,
    optional: false,
    size: fixed(143),
  },
  { fid: FID.CARD_DOWNLOAD, name: 'Last download', signed: false, optional: false, size: fixed(4) },
  {
    fid: FID.DRIVING_LICENCE_INFO,
    name: 'Driving licence',
    signed: true,
    optional: false,
    size: fixed(53),
  },
  {
    fid: FID.EVENTS_DATA,
    name: 'Events',
    signed: true,
    optional: false,
    size: (a) => a.eventsPerType * 24 * 6,
  },
  {
    fid: FID.FAULTS_DATA,
    name: 'Faults',
    signed: true,
    optional: false,
    size: (a) => a.faultsPerType * 24 * 2,
  },
  {
    fid: FID.DRIVER_ACTIVITY_DATA,
    name: 'Driver activity',
    signed: true,
    optional: false,
    size: (a) => a.activityStructureLength + 4,
  },
  {
    fid: FID.VEHICLES_USED,
    name: 'Vehicles used',
    signed: true,
    optional: false,
    size: (a) => a.vehicleRecords * 31 + 2,
  },
  {
    fid: FID.PLACES,
    name: 'Places',
    signed: true,
    optional: false,
    size: (a) => a.placeRecords * 10 + 1,
  },
  {
    fid: FID.CURRENT_USAGE,
    name: 'Current vehicle',
    signed: true,
    optional: false,
    size: fixed(19),
  },
  {
    fid: FID.CONTROL_ACTIVITY_DATA,
    name: 'Last roadside check',
    signed: true,
    optional: false,
    size: fixed(46),
  },
  // Present on newer cards; an older card without it is still a good download.
  {
    fid: FID.SPECIFIC_CONDITIONS,
    name: 'Specific conditions',
    signed: true,
    optional: true,
    size: fixed(280),
  },
];

/** A second-generation file. It is read to its end. */
export interface G2FileSpec {
  readonly fid: number;
  readonly name: string;
  readonly signed: boolean;
  readonly optional: boolean;
}

const certificate = (fid: number, name: string, optional = false): G2FileSpec => ({
  fid,
  name: `${name} (second generation)`,
  signed: false,
  optional,
});
const signedFile = (fid: number, name: string, optional = false): G2FileSpec => ({
  fid,
  name: `${name} (second generation)`,
  signed: true,
  optional,
});

/** Read first: it says what size of key the card signs with, which decides how every other file is hashed and signed. */
export const G2_SIGN_CERTIFICATE = certificate(FID.CARD_SIGN_CERTIFICATE, 'Card certificate');

/** The other certificates. Neither is signed; a card without a link certificate is still a good download. */
export const G2_CERTIFICATES: readonly G2FileSpec[] = [
  certificate(FID.CA_CERTIFICATE, 'Authority certificate'),
  certificate(FID.LINK_CERTIFICATE, 'Link certificate', true),
];

export const G2_APPLICATION_IDENTIFICATION = signedFile(
  FID.APPLICATION_IDENTIFICATION,
  'Application identification',
);

/**
 * The signed files, as the download protocol lists them (Appendix 7, DDP_035). The date of the last download is deliberately not
 * among them. The "if present" ones are only on version 2 cards.
 */
export const G2_FILES: readonly G2FileSpec[] = [
  signedFile(FID.APPLICATION_IDENTIFICATION_V2, 'Application identification, version 2', true),
  signedFile(FID.IDENTIFICATION, 'Card and holder details'),
  signedFile(FID.DRIVING_LICENCE_INFO, 'Driving licence'),
  signedFile(FID.EVENTS_DATA, 'Events'),
  signedFile(FID.FAULTS_DATA, 'Faults'),
  signedFile(FID.DRIVER_ACTIVITY_DATA, 'Driver activity'),
  signedFile(FID.VEHICLES_USED, 'Vehicles used'),
  signedFile(FID.PLACES, 'Places'),
  signedFile(FID.CURRENT_USAGE, 'Current vehicle'),
  signedFile(FID.CONTROL_ACTIVITY_DATA, 'Last roadside check'),
  signedFile(FID.SPECIFIC_CONDITIONS, 'Specific conditions'),
  signedFile(FID.VEHICLE_UNITS_USED, 'Vehicle units used'),
  signedFile(FID.GNSS_PLACES, 'Positions'),
  signedFile(FID.PLACES_AUTHENTICATION, 'Places check', true),
  signedFile(FID.GNSS_PLACES_AUTHENTICATION, 'Positions check', true),
  signedFile(FID.BORDER_CROSSINGS, 'Border crossings', true),
  signedFile(FID.LOAD_UNLOAD_OPERATIONS, 'Loading and unloading', true),
  signedFile(FID.LOAD_TYPE_ENTRIES, 'Load types', true),
];

/** How many files the second-generation application adds: its two kinds of certificate, its identification, then the rest. */
export const G2_STEPS = 1 + G2_CERTIFICATES.length + 1 + G2_FILES.length;

/** How many files a first-generation download reads, for a progress count (the root files, the identification, then the rest). */
export const TOTAL_STEPS = ROOT_FILES.length + 1 + APPLICATION_FILES.length;

export function fidText(fid: number): string {
  return fid.toString(16).toUpperCase().padStart(4, '0');
}
