export function variables() {
  const result = { "--scheme": "light", "--font-heading": "serif", "--font-body": "sans-serif" };
  for (const name of ["surface-base", "surface-default", "surface-raised", "action-primary", "action-primary-hover",
    "action-primary-pressed", "action-on-primary", "text-primary", "text-secondary", "text-muted", "border-default",
    "status-success", "status-error", "status-warning", "status-info"]) {
    result[`--colour-${name}`] = "#123456";
    result[`--colour-${name}-rgb`] = "18 52 86";
  }
  for (const name of ["tag", "control", "panel", "pill"]) result[`--radius-${name}`] = "4px";
  for (const name of ["raised", "floating", "overlay"]) result[`--shadow-${name}`] = "none";
  return result;
}
