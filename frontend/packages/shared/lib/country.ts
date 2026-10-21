/**
 * R5-18: the name of a nationality, an ISO 3166-1 alpha-2 code as guests declare it (`DE`), in the reader's
 * language through `Intl.DisplayNames` ("Đức", "Germany", "독일"). Names are never hand-kept: an unknown or malformed
 * code, or a runtime without region names, shows the code as sent.
 */
export function countryName(code: string | null | undefined, locale: string): string | null {
  const region = code?.trim().toUpperCase();
  if (!region) return null;
  if (!/^[A-Z]{2}$/.test(region) || typeof Intl.DisplayNames !== 'function') return region;
  try {
    return new Intl.DisplayNames([locale], { type: 'region', fallback: 'code' }).of(region) ?? region;
  } catch {
    return region;
  }
}

/**
 * R6-web-20: the ISO 3166-1 alpha-2 codes a nationality picker offers and the backend stores. R7-19: territories where
 * nobody is a national (Antarctica AQ, Bouvet Island BV, Heard and McDonald Islands HM, French Southern Territories TF,
 * US Outlying Islands UM, South Georgia GS) are left out; a stored one still reads by name and stays selectable.
 */
export const COUNTRY_CODES: readonly string[] = (
  'AD AE AF AG AI AL AM AO AR AS AT AU AW AX AZ BA BB BD BE BF BG BH BI BJ BL BM BN BO BQ BR BS BT BW BY BZ CA CC ' +
  'CD CF CG CH CI CK CL CM CN CO CR CU CV CW CX CY CZ DE DJ DK DM DO DZ EC EE EG EH ER ES ET FI FJ FK FM FO FR GA ' +
  'GB GD GE GF GG GH GI GL GM GN GP GQ GR GT GU GW GY HK HN HR HT HU ID IE IL IM IN IO IQ IR IS IT JE JM JO JP KE ' +
  'KG KH KI KM KN KP KR KW KY KZ LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MF MG MH MK ML MM MN MO MP MQ MR MS ' +
  'MT MU MV MW MX MY MZ NA NC NE NF NG NI NL NO NP NR NU NZ OM PA PE PF PG PH PK PL PM PN PR PS PT PW PY QA RE RO ' +
  'RS RU RW SA SB SC SD SE SG SH SI SJ SK SL SM SN SO SR SS ST SV SX SY SZ TC TD TG TH TJ TK TL TM TN TO TR TT TV ' +
  'TW TZ UA UG US UY UZ VA VC VE VG VI VN VU WF WS YE YT ZA ZM ZW'
).split(' ');

/** Nationalities most guests of a Vietnamese hotel declare, offered first. */
const COMMON_COUNTRIES = ['VN', 'KR', 'CN', 'JP', 'TW', 'US', 'AU', 'TH', 'SG', 'MY', 'FR', 'DE', 'GB', 'RU', 'IN'];

/**
 * R6-web-20: the options of a nationality picker in the reader's language: the common nationalities first, then every
 * other country alphabetically. A stored code outside the list (an older declaration) stays selectable as sent.
 */
export function countryOptions(locale: string, current?: string | null): { value: string; label: string }[] {
  const option = (code: string) => ({ value: code, label: countryName(code, locale) ?? code });
  const collator = new Intl.Collator(locale);
  const others = COUNTRY_CODES.filter((code) => !COMMON_COUNTRIES.includes(code))
    .map(option)
    .sort((a, b) => collator.compare(a.label, b.label));
  const kept = current && !COUNTRY_CODES.includes(current) ? [option(current)] : [];
  return [...kept, ...COMMON_COUNTRIES.map(option), ...others];
}
