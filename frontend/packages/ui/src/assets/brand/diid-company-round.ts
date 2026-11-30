import type { SvgAssetSource } from '../types';
import { diidCompanyAsset } from './diid-company';

const squareBackground = 'd="M0 0H512V512H0Z"';
const roundBackground = 'd="M256 0a256 256 0 1 1 0 512a256 256 0 1 1 0-512Z"';

if (!diidCompanyAsset.xml.includes(squareBackground)) {
  throw new Error('diid-company.svg no longer has the square background diidCompanyRoundAsset clips.');
}

/** The DIID company mark clipped to a circle; glyph and gradient stay those of diid-company.svg. */
const xml = diidCompanyAsset.xml.replace(squareBackground, roundBackground);
export const diidCompanyRoundAsset: SvgAssetSource = {
  xml,
  width: 512,
  height: 512,
  get uri() {
    return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(xml);
  },
};
