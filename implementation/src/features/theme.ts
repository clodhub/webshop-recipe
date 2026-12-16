import { cssVariables, renderCss } from '../../components/site-theme/web/index.ts';
import { cssVariables as generalVariables, tokens } from '../../components/theme/web/index.ts';
import { shopTheme } from './theme-values.ts';

export const theme = shopTheme(tokens());
export const themeVariables: Record<string, string> = cssVariables(generalVariables(tokens()));
export const themeCss: string = renderCss(generalVariables(tokens()));
