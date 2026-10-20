// Inter from Google Fonts, matching Penpot Console. SIL Open Font License.
import inter400 from './assets/fonts/inter-400.ttf?url';
import inter500 from './assets/fonts/inter-500.ttf?url';
import inter600 from './assets/fonts/inter-600.ttf?url';
import inter700 from './assets/fonts/inter-700.ttf?url';
export const desktopFontCSS = [
  `@font-face {
  font-family: 'Inter';
  font-style: normal;
  font-weight: 400;
  font-display: swap;
  src: url(${inter400}) format('truetype');
}`,
  `@font-face {
  font-family: 'Inter';
  font-style: normal;
  font-weight: 500;
  font-display: swap;
  src: url(${inter500}) format('truetype');
}`,
  `@font-face {
  font-family: 'Inter';
  font-style: normal;
  font-weight: 600;
  font-display: swap;
  src: url(${inter600}) format('truetype');
}`,
  `@font-face {
  font-family: 'Inter';
  font-style: normal;
  font-weight: 700;
  font-display: swap;
  src: url(${inter700}) format('truetype');
}`,
].join('\n');
