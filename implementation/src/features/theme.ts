// The site's look: the theme component's installed look (components/theme/) with its primary colour setting, as the stylesheet
// of CSS variables, the @font-face rules for the font files the build copies to public/ (scripts/theme-fonts.ts), and the
// opaque colour table the emails use.
import { colourTable, fontFaceRules, renderCss, tokens } from '../../components/theme/web/index.ts';

const look = tokens();
export const themeCss: string = renderCss(look);
export const fontCss: string = fontFaceRules(look, '/');
export const colours = colourTable(look);
