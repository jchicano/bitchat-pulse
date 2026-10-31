export interface Nip11Result {
  httpStatus: number | null;
  software: string | null;
  version: string | null;
  supportedNips: number[] | null;
  authRequired: boolean | null;
  paymentRequired: boolean | null;
  restrictedWrites: boolean | null;
  minPowDifficulty: number | null;
}

export interface Nip11Options {
  timeoutMs: number;
  userAgent: string;
  fetchImpl?: typeof fetch;
}

const MAX_FIELD = 120;

export function emptyNip11(): Nip11Result {
  return {
    httpStatus: null,
    software: null,
    version: null,
    supportedNips: null,
    authRequired: null,
    paymentRequired: null,
    restrictedWrites: null,
    minPowDifficulty: null,
  };
}

export function relayHttpUrl(relayUrl: string): string {
  const url = new URL(relayUrl);
  if (url.protocol === "wss:") url.protocol = "https:";
  else if (url.protocol === "ws:") url.protocol = "http:";
  return url.toString();
}

function text(value: unknown): string | null {
  return typeof value === "string" && value.length > 0 ? value.slice(0, MAX_FIELD) : null;
}

function bool(value: unknown): boolean | null {
  return typeof value === "boolean" ? value : null;
}

function num(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

/**
 * Read-only NIP-11 document fetch. A relay that does not serve NIP-11 is not
 * "down": only the WebSocket probe decides that. Fields we do not recognize are
 * dropped, so no unexpected relay payload is persisted wholesale.
 */
export async function probeNip11(relayUrl: string, options: Nip11Options): Promise<Nip11Result> {
  const result = emptyNip11();
  const doFetch = options.fetchImpl ?? fetch;
  let response: Response;
  try {
    response = await doFetch(relayHttpUrl(relayUrl), {
      headers: { Accept: "application/nostr+json", "User-Agent": options.userAgent },
      signal: AbortSignal.timeout(options.timeoutMs),
      redirect: "follow",
    });
  } catch {
    return result;
  }
  result.httpStatus = response.status;
  let doc: unknown;
  try {
    doc = await response.json();
  } catch {
    return result;
  }
  if (typeof doc !== "object" || doc === null) return result;
  const info = doc as Record<string, unknown>;
  const limitation = (typeof info.limitation === "object" && info.limitation !== null
    ? info.limitation
    : {}) as Record<string, unknown>;

  result.software = text(info.software);
  result.version = text(info.version);
  result.supportedNips = Array.isArray(info.supported_nips)
    ? info.supported_nips.filter((n): n is number => typeof n === "number")
    : null;
  result.authRequired = bool(limitation.auth_required);
  result.paymentRequired = bool(limitation.payment_required);
  result.restrictedWrites = bool(limitation.restricted_writes);
  result.minPowDifficulty = num(limitation.min_pow_difficulty);
  return result;
}
