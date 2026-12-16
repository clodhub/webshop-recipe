import type { Tokens } from '../../components/theme/web/index.ts';

export function shopTheme(tokens: Tokens) {
  const { colour, radius, type } = tokens;
  return {
    name: tokens.name, scheme: tokens.scheme, font: tokens.font,
    colour: {
      background: colour.surface.base, surface: colour.surface.default, raised: colour.surface.raised,
      accent: colour.action.primary, accentLight: colour.action.primaryHover, accentDark: colour.action.primaryPressed,
      onAccent: colour.action.onPrimary, text: colour.text.primary, textSoft: colour.text.secondary, muted: colour.text.muted,
      border: colour.border.default, borderAccent: colour.action.primary,
      success: colour.status.success, error: colour.status.error, warning: colour.status.warning, info: colour.status.info,
    },
    radius: { sm: radius.tag, md: radius.control, lg: radius.panel, full: radius.pill },
    scale: {
      display: type.display, h1: type.title, h2: type.heading, h3: type.subheading, h4: type.label,
      'body-lg': type.bodyLarge, body: type.body, 'body-sm': type.bodySmall, caption: type.caption,
    },
  };
}

export type ShopTheme = ReturnType<typeof shopTheme>;
