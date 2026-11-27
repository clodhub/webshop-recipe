// The content step's rule for prices: every row of an item's price tables has a price in the shop's currency, and every
// item has a price. shop-catalogue reports a row without one as a warning naming the file and the row, and keeps building;
// here those warnings become the refusal, and an item left without a price is refused even when no warning names it.
export type BuiltCatalogues = {
  catalogues: Record<string, { categories: Array<{ slug: string; items: Array<{ slug: string; options: unknown[] }> }> }>;
  warnings: string[];
};

const ROW = /^(.+?): price table (\d+) row (\d+) has no price in [A-Z]{3}: (.*)$/;
const NO_PRICE = /^(.+?): (no price in the price tables|no price table under a details heading)$/;

// The warnings left to show, and the refusal's lines (none when the content keeps the rule): what has no price, file and
// row, then what to do. `folder` is the catalogue's folder, as the lines name it.
export function priceRule(built: BuiltCatalogues, currency: string, folder = 'content/catalogue'): { warnings: string[]; refusal: string[] } {
  const warnings: string[] = [];
  const missing: string[] = [];
  const named = new Set<string>();
  for (const warning of built.warnings) {
    const row = ROW.exec(warning);
    const none = row ? null : NO_PRICE.exec(warning);
    if (row) {
      missing.push(`${folder}/${row[1]}, price table ${row[2]}, row ${row[3]}: ${row[4]}`);
      named.add(row[1]);
    } else if (none) {
      if (!named.has(none[1])) missing.push(`${folder}/${none[1]}: ${none[2] === 'no price in the price tables' ? 'no row of its price tables has one' : 'no price table'}`);
      named.add(none[1]);
    } else {
      warnings.push(warning);
    }
  }
  if (missing.length === 0) {
    for (const [language, catalogue] of Object.entries(built.catalogues)) {
      for (const category of catalogue.categories) {
        for (const item of category.items) if (item.options.length === 0) missing.push(`${category.slug}/${item.slug} in the ${language} catalogue: no price`);
      }
    }
  }
  if (missing.length === 0) return { warnings, refusal: [] };
  return {
    warnings,
    refusal: [
      `content: no price in ${currency}, the shop's currency, in:`,
      ...missing.map((line) => `  ${line}`),
      `Write every price in ${currency} ("Writing the shop's content" in the web shop recipe's INSTRUCTIONS.md), then build again.`,
    ],
  };
}
