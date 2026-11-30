/** A deviation from a standard, with its sign: "+25%", "-10%", "0%". */
export const signedPercent = (value: number) => `${value > 0 ? '+' : ''}${value}%`;

/** A share of capacity; unknown stays "—", never 0%. */
export const percentText = (percent: number | null) => (percent == null ? '—' : `${percent}%`);
