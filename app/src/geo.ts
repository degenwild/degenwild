// Geographic access restriction (configured in #admin → Access, stored in site_settings, OFF by default).
// The browser asks GET /api/site-settings?geo=1; Vercel tells the function the visitor's country from the IP
// (x-vercel-ip-country), the function compares it with the owner's list and answers { restricted }.
// Limits: IP location only (a VPN gets around it), and the on-chain program stays reachable for anyone who
// talks to Solana directly. It is the site-level control that platforms like Degen Coin Flip also rely on.
import { useEffect, useState } from 'react';

export type GeoKind = 'legal' | 'voluntary';
export type GeoPreset = { code: string; kind: GeoKind; group: string; why: string };

/** ISO 3166-1 alpha-2 ("US") or ISO 3166-2 subdivision ("UA-43"). */
export const GEO_CODE = /^[A-Z]{2}(-[A-Z0-9]{1,3})?$/;

// Starting point for the owner, NOT legal advice. "legal" = we found a law/sanctions reason that very likely
// applies to DegenWild; "voluntary" = operator choice / risk appetite. Confirm with a Swiss gaming lawyer.
export const GEO_PRESETS: GeoPreset[] = [
  { code: 'CH', kind: 'legal', group: 'Switzerland (home)', why: 'Gambling Act (BGS): online casino-type games for Swiss players need a Swiss casino concession. ESBK blocks unlicensed sites.' },

  { code: 'KP', kind: 'legal', group: 'Sanctions (SECO / EU / OFAC)', why: 'Comprehensive sanctions; also FATF call for action.' },
  { code: 'IR', kind: 'legal', group: 'Sanctions (SECO / EU / OFAC)', why: 'Comprehensive sanctions; also FATF call for action.' },
  { code: 'UA-43', kind: 'legal', group: 'Sanctions (SECO / EU / OFAC)', why: 'Crimea: territorial sanctions.' },
  { code: 'UA-40', kind: 'legal', group: 'Sanctions (SECO / EU / OFAC)', why: 'Sevastopol: territorial sanctions.' },
  { code: 'UA-14', kind: 'legal', group: 'Sanctions (SECO / EU / OFAC)', why: 'Donetsk: territorial sanctions.' },
  { code: 'UA-09', kind: 'legal', group: 'Sanctions (SECO / EU / OFAC)', why: 'Luhansk: territorial sanctions.' },
  { code: 'SY', kind: 'voluntary', group: 'Sanctions (SECO / EU / OFAC)', why: 'Sanctions partly lifted in 2025; remaining listings. Common to block.' },
  { code: 'CU', kind: 'voluntary', group: 'Sanctions (SECO / EU / OFAC)', why: 'US embargo (binding on US persons, not on a Swiss operator). Common to block.' },
  { code: 'RU', kind: 'voluntary', group: 'Sanctions (SECO / EU / OFAC)', why: 'Swiss/EU measures ban crypto wallet/custody services to Russian residents. DegenWild is non-custodial, but most platforms block.' },
  { code: 'BY', kind: 'voluntary', group: 'Sanctions (SECO / EU / OFAC)', why: 'Same crypto-service measures as Russia.' },
  { code: 'MM', kind: 'voluntary', group: 'FATF high-risk (call for action)', why: 'FATF blacklist (Degen Coin Flip blocks the FATF blacklist).' },

  { code: 'US', kind: 'legal', group: 'Local licence required + active enforcement', why: 'State licensing; unlicensed crypto casinos are pursued (UIGEA, state AGs).' },
  { code: 'GB', kind: 'legal', group: 'Local licence required + active enforcement', why: 'UK Gambling Commission licence required to serve UK players.' },
  { code: 'FR', kind: 'legal', group: 'Local licence required + active enforcement', why: 'ANJ: online casino games are prohibited; blocks offshore sites.' },
  { code: 'NL', kind: 'legal', group: 'Local licence required + active enforcement', why: 'KSA licence required; fines offshore and crypto casinos.' },
  { code: 'AU', kind: 'legal', group: 'Local licence required + active enforcement', why: 'Interactive Gambling Act bans online casino offers; ACMA blocks sites.' },
  { code: 'ES', kind: 'legal', group: 'Local licence required + active enforcement', why: 'DGOJ licence required.' },
  { code: 'DE', kind: 'legal', group: 'Local licence required + active enforcement', why: 'GGL licence required (GlüStV 2021).' },
  { code: 'AT', kind: 'legal', group: 'Local licence required + active enforcement', why: 'State monopoly; courts let players reclaim losses from unlicensed operators.' },
  { code: 'IT', kind: 'legal', group: 'Local licence required + active enforcement', why: 'ADM licence required; blacklist.' },
  { code: 'BE', kind: 'legal', group: 'Local licence required + active enforcement', why: 'Gaming Commission licence required; blacklist.' },
  { code: 'CA-ON', kind: 'legal', group: 'Local licence required + active enforcement', why: 'Ontario: iGaming Ontario registration required.' },

  { code: 'CW', kind: 'voluntary', group: 'Only because of Degen Coin Flip’s licence', why: 'Curaçao licences forbid serving Curaçao. We hold no Curaçao licence.' },
  { code: 'KM', kind: 'voluntary', group: 'Only because of Degen Coin Flip’s licence', why: 'Anjouan (Comoros) licences forbid serving the Comoros. We hold no such licence.' },
  { code: 'BZ', kind: 'voluntary', group: 'Only because of Degen Coin Flip’s licence', why: 'On the Curaçao/Anjouan excluded list.' },
  { code: 'BQ', kind: 'voluntary', group: 'Only because of Degen Coin Flip’s licence', why: 'Sint Eustatius (Statia): Dutch Caribbean, Curaçao-licence exclusion.' },
  { code: 'SX', kind: 'voluntary', group: 'Only because of Degen Coin Flip’s licence', why: 'Sint Maarten: Curaçao-licence exclusion.' },
  { code: 'MF', kind: 'voluntary', group: 'Only because of Degen Coin Flip’s licence', why: 'Saint-Martin (French part).' },
];

/** The preset we suggest loading: every "legal" entry plus the voluntary sanctions/FATF ones (not the licence-only ones). */
export const RECOMMENDED = GEO_PRESETS.filter((p) => p.kind === 'legal' || !p.group.startsWith('Only because')).map((p) => p.code);

const SUB_NAMES: Record<string, string> = { 'UA-43': 'Crimea', 'UA-40': 'Sevastopol', 'UA-14': 'Donetsk', 'UA-09': 'Luhansk', 'CA-ON': 'Ontario (Canada)' };
let regionNames: Intl.DisplayNames | null = null;
export function geoName(code: string): string {
  if (SUB_NAMES[code]) return SUB_NAMES[code];
  try {
    regionNames ??= new Intl.DisplayNames(['en'], { type: 'region' });
    return regionNames.of(code.slice(0, 2)) ?? code;
  } catch {
    return code;
  }
}

export type GeoStatus = { country: string | null; region: string | null; enabled: boolean; restricted: boolean; blocked?: string[]; notes?: Record<string, GeoKind>; ready?: boolean };

let cache: GeoStatus | null = null;
let inflight: Promise<GeoStatus | null> | null = null;

export function fetchGeo(force = false, fresh = false): Promise<GeoStatus | null> {
  if (cache && !force) return Promise.resolve(cache);
  inflight ??= fetch(`/api/site-settings?geo=1${fresh ? '&fresh=1' : ''}`, { cache: 'no-store' })
    .then((r) => (r.ok ? (r.json() as Promise<GeoStatus>) : null))
    .then((g) => (cache = g ?? cache))
    .catch(() => cache)
    .finally(() => (inflight = null));
  return inflight;
}

/** null while loading. On any error the site stays open (fail-open: an outage must not lock everyone out). */
export function useGeo(): GeoStatus | null {
  const [g, setG] = useState<GeoStatus | null>(cache);
  useEffect(() => {
    let live = true;
    void fetchGeo().then((x) => live && setG(x ?? { country: null, region: null, enabled: false, restricted: false }));
    return () => void (live = false);
  }, []);
  return g;
}
