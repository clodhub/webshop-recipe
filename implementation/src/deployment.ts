type Environment = Record<string, string | undefined>;

export const isPreviewDeployment = (env: Environment = process.env): boolean =>
  env.BOOKING_PREVIEW === '1' || env.VERCEL_ENV === 'preview' || ['deploy-preview', 'branch-deploy'].includes(env.CONTEXT ?? '');

export function previewSiteAddress(env: Environment = process.env): string {
  const value = env.PREVIEW_SITE_ADDRESS ?? env.DEPLOY_URL ?? (env.VERCEL_URL ? `https://${env.VERCEL_URL}` : undefined);
  let address: URL;
  try { address = new URL(value ?? ''); }
  catch { throw new Error('Previews require PREVIEW_SITE_ADDRESS or their provider deployment address'); }
  if (address.protocol !== 'https:' || address.username || address.password || address.search || address.hash
    || address.pathname !== '/') throw new Error('The preview site address must be an isolated HTTPS origin');
  const production = env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${env.VERCEL_PROJECT_PRODUCTION_URL}` : env.URL;
  let productionOrigin: string | undefined;
  if (production) {
    try { productionOrigin = new URL(production).origin; }
    catch { throw new Error('The configured production origin is invalid'); }
  }
  if (productionOrigin === address.origin) throw new Error('The preview site address cannot be the production origin');
  return address.origin;
}

function identifier(value: string | undefined, name: string): string {
  const text = value?.trim() ?? '';
  if (!text || text.length > 100 || /[\u0000-\u001f\u007f\ud800-\udfff]/u.test(text)) throw new Error(`${name} is required for isolated previews`);
  return text;
}

function credentials(value: string): string | null {
  if (!/^mongodb(?:\+srv)?:\/\//.test(value)) return null;
  const authority = value.slice(value.indexOf('://') + 3).split(/[/?#]/, 1)[0];
  const at = authority.lastIndexOf('@');
  const separator = authority.indexOf(':');
  if (at < 0 || separator < 1 || separator >= at - 1) return null;
  try { return JSON.stringify([decodeURIComponent(authority.slice(0, separator)), decodeURIComponent(authority.slice(separator + 1, at))]); }
  catch { return null; }
}

export function previewRecordsConfiguration(database: string, productionUri: string | undefined, env: Environment = process.env) {
  identifier(env.BOOKING_ORGANISATION_ID, 'BOOKING_ORGANISATION_ID');
  identifier(env.BOOKING_PREVIEW_INSTALLATION_ID, 'BOOKING_PREVIEW_INSTALLATION_ID');
  const uri = env.PREVIEW_RECORDS_URI?.trim() ?? '';
  const previewDatabase = env.PREVIEW_RECORDS_DATABASE?.trim() ?? '';
  const identity = credentials(uri);
  if (!identity) throw new Error('PREVIEW_RECORDS_URI must contain dedicated authenticated MongoDB credentials');
  if (!/^preview-[a-z0-9][a-z0-9-]{0,55}$/.test(previewDatabase) || previewDatabase === database) {
    throw new Error('PREVIEW_RECORDS_DATABASE must name a distinct preview-prefixed database');
  }
  if (productionUri && (uri === productionUri.trim() || identity === credentials(productionUri.trim()))) {
    throw new Error('Preview records must not reuse production credentials');
  }
  previewSiteAddress(env);
  return { uri, database: previewDatabase };
}
