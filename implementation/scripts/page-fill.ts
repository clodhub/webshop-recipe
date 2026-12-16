// The shop's details in a content page: %shop.name%, %shop.legalName%, %shop.email%, %shop.phone% and %shop.address% are
// filled in from content/shop.json. A line whose detail is empty is left out, and so is a section heading left with nothing
// under it (the page's title stays): a shop without an email address, a phone number or an address shows no empty line for it.
const HEADING = /^(#{1,6})\s/;

export function fillPage(text: string, details: Record<string, string>, file: string): string {
  const lines: string[] = [];
  for (const line of text.split('\n')) {
    let empty = false;
    const filled = line.replace(/%shop\.([A-Za-z]+)%/g, (whole, key: string) => {
      if (!(key in details)) throw new Error(`${file}: unknown placeholder ${whole}`);
      if (!details[key].trim()) empty = true;
      return details[key];
    });
    if (!empty) lines.push(filled);
  }
  // From the end, so a heading whose subheadings all went goes too.
  for (let index = lines.length - 1; index >= 0; index--) {
    const level = HEADING.exec(lines[index])?.[1].length;
    if (level === undefined || level === 1) continue;
    const next = lines.slice(index + 1).find((line) => line.trim() !== '');
    const nextLevel = next === undefined ? 0 : HEADING.exec(next)?.[1].length;
    if (nextLevel !== undefined && nextLevel <= level) lines.splice(index, 1);
  }
  return lines.join('\n');
}
