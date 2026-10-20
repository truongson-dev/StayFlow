/** Original illustration pigments, separate from UI control colors and document inks. */
export function checkinArtColors(dark: boolean) {
  return {
    surface: dark ? '#263d4b' : '#fffcf5',
    halo: dark ? '#25474e' : '#e0eeee',
    skySoft: dark ? '#294b63' : '#e7f3fc',
    sky: dark ? '#487997' : '#aed4ed',
    blue: dark ? '#73afd0' : '#79b7db',
    coralSoft: dark ? '#5c4141' : '#ffebe2',
    coral: dark ? '#d5947e' : '#eaa187',
    goldSoft: dark ? '#5c5039' : '#fff1cd',
    gold: dark ? '#d9b46c' : '#f0c76f',
    mintSoft: dark ? '#294e45' : '#e1f1e8',
    mint: dark ? '#77b39d' : '#91c6b1',
    violetSoft: dark ? '#45405f' : '#f0eafd',
    violet: dark ? '#a298c9' : '#b6a9df',
    skin: '#e5b18b',
    skinLight: '#f3ccaa',
    skinDeep: '#b97e64',
    hair: '#304653',
    detail: '#294655',
    success: dark ? '#4ea47f' : '#258566',
    white: '#fffdf8',
  };
}
