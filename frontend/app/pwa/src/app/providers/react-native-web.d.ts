/** The one react-native-web API the PWA reads itself: the style sheet its primitives fill, for the server HTML. */
declare module 'react-native-web' {
  export const StyleSheet: { getSheet(): { id: string; textContent: string } };
}
