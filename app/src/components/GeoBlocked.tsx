// Shown instead of the site when the visitor's IP location is on the owner's restricted list (src/geo.ts).
import { type GeoStatus, geoName } from '../geo';

/** The list entry that matched: the region (e.g. UA-43 Crimea) when that is what's listed, else the country. */
function placeOf(geo: GeoStatus | null): string | null {
  if (!geo?.country) return null;
  const code = geo.region && geo.blocked?.includes(geo.region) ? geo.region : geo.country;
  const name = geoName(code);
  return name === code ? code : `${name} (${code})`;
}

export function GeoBlocked({ inline = false, geo = null }: { inline?: boolean; geo?: GeoStatus | null }) {
  const place = placeOf(geo);
  return (
    <div className={`geo-blocked ${inline ? 'inline' : ''}`} role="alert">
      <img className="geo-blocked-logo" src={`${import.meta.env.BASE_URL}degenwild-logo-t.png`} alt="DegenWild" />
      <h1>ACCESS RESTRICTED</h1>
      <p>Your location is currently restricted from accessing DEGENWILD due to applicable legal and regulatory requirements.</p>
      {place && (
        <div className="geo-blocked-where">
          Detected location: <b>{place}</b>
        </div>
      )}
    </div>
  );
}
