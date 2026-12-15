/** One email going out from WagonWise's own sales mailbox. Plain text only: a sales email is a note from a person. */
export interface SalesMessage {
  readonly to: string;
  readonly subject: string;
  readonly text: string;
  /** The branded version of the same email; the mail app shows it and falls back to `text`. */
  readonly html?: string | undefined;
}

/** Sends WagonWise's own sales emails. Throws when the mail server does not take the message. */
export interface SalesMailer {
  /** The address emails go out from, shown to the person pressing Send. */
  readonly from: string;
  send(message: SalesMessage): Promise<void>;
}
