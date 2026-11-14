import type { ReactNode, RefObject } from 'react';
import type { ScrollView } from 'react-native';
import { hasPermission, type MyAccess } from '@repo/entities/access';
import type { Identity } from '@repo/entities/session';
import type { HttpClient } from '@repo/shared/api';
import { AccommodationPage } from '../../pages/accommodation';
import { ConfigurationEditor, ConfigurationPage } from '../../pages/configuration';
import { SettingsPage } from '../../pages/settings';
import type { PlatformRuntime } from '../providers/platform-runtime';
import type { WorkspaceDependencies } from './workspace-context';
import type { WorkspaceFeatures } from './use-workspace-features';
import type { WorkspaceRights } from './workspace-rights';
import type { Screen } from './workspace-screen';

/** Settings with the guide, support, shift end and sign-out, and the hotel information and configuration screens. */
export function SettingsScreens({
  screen,
  runtime,
  client,
  dependencies,
  identity,
  access,
  rights: { canReadAccommodation, canReadBusiness, canReadSystem },
  features,
  workspaceMounted,
  shiftEndsAt,
  updateCard,
  signingOut,
  signOutError,
  scroll,
  onShowGuide,
  onSupport,
  onEndShift,
  onSignOut,
  open,
}: {
  screen: Screen;
  runtime: PlatformRuntime;
  client: HttpClient;
  dependencies: WorkspaceDependencies;
  identity: Identity;
  access: MyAccess | undefined;
  rights: WorkspaceRights;
  features: WorkspaceFeatures | null;
  workspaceMounted: boolean;
  shiftEndsAt: string | undefined;
  updateCard: ReactNode;
  signingOut: boolean;
  signOutError: string | null;
  scroll: RefObject<ScrollView | null>;
  onShowGuide: () => void;
  onSupport: (() => void) | undefined;
  onEndShift: (() => void) | undefined;
  onSignOut: () => void;
  open: (next: Screen) => void;
}) {
  const configurationRights = (resource: 'business_policy' | 'system_flag') => ({
    create: hasPermission(access, `configuration.${resource}.create`),
    update: hasPermission(access, `configuration.${resource}.update`),
    delete: hasPermission(access, `configuration.${resource}.delete`),
  });
  return (
    <>
      {screen.name === 'settings' && (
        <SettingsPage
          onShowGuide={onShowGuide}
          updateCard={updateCard}
          onSupport={onSupport}
          operationalEnabled={workspaceMounted}
          dependencies={{ ...dependencies, client }}
          identity={identity}
          access={access}
          busy={signingOut}
          onEndShift={onEndShift}
          shiftEndsAt={shiftEndsAt}
          onAccommodation={canReadAccommodation ? () => open({ name: 'accommodation' }) : undefined}
          onConfiguration={canReadBusiness || canReadSystem ? () => open({ name: 'configuration' }) : undefined}
          error={signOutError}
          onSignOut={onSignOut}
        />
      )}
      {screen.name === 'accommodation' && canReadAccommodation && (
        <AccommodationPage
          dependencies={{ ...dependencies, getScope: runtime.getSessionScope }}
          canUpdate={hasPermission(access, 'property.accommodation.update')}
          onModeChange={() => scroll.current?.scrollTo({ y: 0, animated: false })}
        />
      )}
      {screen.name === 'configuration' && (
        <ConfigurationPage
          dependencies={dependencies}
          canReadBusiness={canReadBusiness}
          canReadSystem={canReadSystem}
          businessFeature={features?.businessPolicy}
          systemFeature={features?.systemFlag}
          businessRights={configurationRights('business_policy')}
          systemRights={configurationRights('system_flag')}
          onModeChange={() => scroll.current?.scrollTo({ y: 0, animated: false })}
        />
      )}
      {screen.name === 'business-policy' && canReadBusiness && features && (
        <ConfigurationEditor
          kind="business"
          key="business"
          dependencies={features.operations.dependencies}
          feature={features.businessPolicy}
          rights={configurationRights('business_policy')}
          onModeChange={() => scroll.current?.scrollTo({ y: 0, animated: false })}
        />
      )}
      {screen.name === 'system-flag' && canReadSystem && features && (
        <ConfigurationEditor
          kind="system"
          key="system"
          dependencies={features.operations.dependencies}
          feature={features.systemFlag}
          rights={configurationRights('system_flag')}
          onModeChange={() => scroll.current?.scrollTo({ y: 0, animated: false })}
        />
      )}
    </>
  );
}
