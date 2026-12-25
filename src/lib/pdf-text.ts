/**
 * The PDF uses a standard font, which only has the Windows-1252 characters. Anything else
 * (emoji, ≥, ł) would print as nonsense, so it is replaced by something readable or left out.
 */
const EXTRA = '€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ';

const REPLACE: Record<string, string> = {
  '≥': '>=', '≤': '<=', '≠': '!=', '≈': '±', '→': '->', '←': '<-', '−': '-', '‐': '-', '‑': '-', '×': 'x',
  '✓': 'ok', '✔': 'ok', '✅': 'ok', '⅓': '1/3', '⅔': '2/3', '⅛': '1/8', '⌀': 'Ø', '″': '"', '′': "'", '₂': '2',
  ł: 'l', Ł: 'L', đ: 'd', Đ: 'D', ı: 'i', ĳ: 'ij', Ĳ: 'IJ',
};

const prints = (char: string) => {
  const code = char.codePointAt(0)!;
  return char === '\n' || (code >= 0x20 && code <= 0x7e) || (code >= 0xa0 && code <= 0xff) || EXTRA.includes(char);
};

export function pdfText(text: string): string {
  let out = '';
  // NFC first: a phone may send é as e plus a loose accent.
  for (const char of text.normalize('NFC')) {
    if (char === '\t') out += ' ';
    else if (char in REPLACE) out += REPLACE[char];
    else if (prints(char)) out += char;
    // č → c: the letter without its accent.
    else out += [...char.normalize('NFD')].filter(prints).join('');
  }
  // What was left out leaves double spaces behind.
  return out === text ? text : out.replace(/ {2,}/g, ' ').replace(/ +$/gm, '');
}
