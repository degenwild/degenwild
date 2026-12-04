// Shown instead of the site when the visitor's IP location is on the owner's restricted list (src/geo.ts).
export function GeoBlocked({ inline = false }: { inline?: boolean }) {
  return (
    <div className={`geo-blocked ${inline ? 'inline' : ''}`} role="alert">
      <img className="geo-blocked-logo" src={`${import.meta.env.BASE_URL}degenwild-logo-t.png`} alt="DegenWild" />
      <h1>ACCESS RESTRICTED</h1>
      <p>Your location is currently restricted from accessing DEGENWILD due to applicable legal and regulatory requirements.</p>
    </div>
  );
}
