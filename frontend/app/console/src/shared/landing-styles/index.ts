import layout from './layout.module.css';
export const landingScope = layout.scope;
/** Compose common layout and slice-local CSS, retaining stable reveal hooks. */
export function layoutClasses(styles: Record<string, string>, value: string): string {
  return value
    .split(/\s+/)
    .filter(Boolean)
    .flatMap((name) => {
      const classes = [layout[name], styles[name]].filter(Boolean);
      return classes.length ? classes : [name];
    })
    .join(' ');
}
