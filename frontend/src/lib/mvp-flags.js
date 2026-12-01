export function isFullSurfaceEnabled(envOverride = null) {
  const env = envOverride || (typeof import.meta !== 'undefined' ? import.meta.env : null);
  if (env?.VITE_FULL_SURFACE === '1') return true;
  if (typeof process !== 'undefined' && process.env?.VITE_FULL_SURFACE === '1') return true;
  return false;
}
