// The site's look: the site-theme component's installed theme and accent colour, as CSS variables.
import { cssVariables, installedSettings, renderCss, resolveTheme, themes } from '../../components/site-theme/web/index.ts';

export const theme = resolveTheme(themes, installedSettings());
export const themeVariables: Record<string, string> = cssVariables(theme);
export const themeCss: string = renderCss(theme);
