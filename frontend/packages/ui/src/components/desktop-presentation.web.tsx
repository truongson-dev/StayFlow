import type { CSSProperties, ReactNode } from 'react';
import { DesktopAppearanceContext } from '../presentation-context';
import styles from './desktop-presentation.module.css';
import { ControlDensityProvider, useControlGeometry, type ControlDensity } from './control-density';

/** Opt-in desktop presentation. Component internals remain owned by their components. */
export function DesktopPresentation({
  children,
  appearance = 'comfortable',
  density = 'default',
}: {
  children: ReactNode;
  appearance?: 'default' | 'comfortable';
  density?: ControlDensity;
}) {
  return (
    <DesktopAppearanceContext.Provider value={appearance}>
      <ControlDensityProvider density={density}>
        <PresentationSurface appearance={appearance}>{children}</PresentationSurface>
      </ControlDensityProvider>
    </DesktopAppearanceContext.Provider>
  );
}

function PresentationSurface({ children, appearance }: { children: ReactNode; appearance: 'default' | 'comfortable' }) {
  const { height } = useControlGeometry();
  return (
    <div
      className={appearance === 'comfortable' ? styles.root : undefined}
      style={{ display: 'contents', '--desktop-control-height': `${height ?? 44}px` } as CSSProperties}
    >
      {children}
    </div>
  );
}
