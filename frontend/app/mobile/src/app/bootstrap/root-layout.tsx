import { useState } from 'react';
import { Slot } from 'expo-router';
import { AppProviders } from '../providers';
import { appConfig } from '../config';
import { BrandLaunch } from './brand-launch';
import { MobileApp } from './mobile-app';

export function RootLayout() {
  const [launchComplete, setLaunchComplete] = useState(false);

  // The launch animation owns the first frame. AppProviders is intentionally not mounted yet because mounting it
  // connects rememberedSession and begins the credential/session restore.
  if (!launchComplete) return <BrandLaunch onFinished={() => setLaunchComplete(true)} />;

  return (
    <AppProviders config={appConfig}>
      <MobileApp>
        <Slot />
      </MobileApp>
    </AppProviders>
  );
}
