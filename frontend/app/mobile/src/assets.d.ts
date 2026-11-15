declare module '*.png' {
  const source: number;
  export default source;
}

declare module '*.module.css' {
  const styles: Readonly<Record<string, string>>;
  export default styles;
}
