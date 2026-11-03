import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Button, Plus, Tabs, XStack, YStack } from '@di/ui';
import type { HttpClient } from '@repo/shared/api';
import { roomTypeRatesQueryOptions } from '@repo/entities/pricing';
import { useConsoleText } from '@/shared/i18n';
import { RatesPanel } from './rates-panel';
import { SeasonsPanel } from './seasons-panel';
import { VouchersPanel } from './vouchers-panel';

type Section = 'rates' | 'seasons' | 'vouchers';

/**
 * Room prices, seasonal rules and vouchers. Pricing is configuration, so the PMS mode does not gate it; each tab
 * and write follows its own `pricing.*` permission code.
 */
export function HotelPricingPage({
  client,
  sessionScope,
  accommodationId,
  timeZone,
  can,
}: {
  client: HttpClient;
  sessionScope: string;
  accommodationId: string;
  timeZone: string;
  can: (permission: string) => boolean;
}) {
  const { t } = useConsoleText();
  const deps = { client, sessionScope, accommodationId };
  const sections = (
    [
      { value: 'rates', label: t('Giá phòng'), permission: 'pricing.rate.read' },
      { value: 'seasons', label: t('Giá mùa'), permission: 'pricing.season.read' },
      { value: 'vouchers', label: t('Voucher'), permission: 'pricing.voucher.read' },
    ] as const
  ).filter((section) => can(section.permission));
  const [chosen, setChosen] = useState<Section>('rates');
  const [creating, setCreating] = useState(false);
  const section = sections.some((item) => item.value === chosen) ? chosen : sections[0]?.value;
  // Season rules name their room type; the price list is the room type catalog pricing already reads.
  const roomTypes = useQuery({
    ...roomTypeRatesQueryOptions(deps),
    enabled: section === 'seasons' && can('pricing.rate.read'),
  });
  const canCreate =
    section === 'seasons' ? can('pricing.season.create') : section === 'vouchers' && can('pricing.voucher.create');
  return (
    <YStack gap={16} minWidth={0}>
      {(sections.length > 1 || canCreate) && (
        <XStack gap={12} alignItems="center" flexWrap="wrap" minWidth={0}>
          {sections.length > 1 && (
            <YStack flex={1} minWidth={200}>
              <Tabs
                items={sections}
                value={section ?? 'rates'}
                onChange={(value) => {
                  setCreating(false);
                  setChosen(value as Section);
                }}
              />
            </YStack>
          )}
          {canCreate && (
            <XStack marginLeft="auto" flexShrink={0}>
              <Button onPress={() => setCreating(true)}>
                <Plus size={16} color="$primaryForeground" />
                {section === 'seasons' ? t('Thêm giá mùa') : t('Thêm voucher')}
              </Button>
            </XStack>
          )}
        </XStack>
      )}
      {section === 'rates' && <RatesPanel {...deps} canUpdate={can('pricing.rate.update')} />}
      {section === 'seasons' && (
        <SeasonsPanel
          {...deps}
          timeZone={timeZone}
          creating={creating}
          onCloseCreation={() => setCreating(false)}
          roomTypes={roomTypes.data ?? []}
          rights={{
            create: can('pricing.season.create'),
            update: can('pricing.season.update'),
            delete: can('pricing.season.delete'),
          }}
        />
      )}
      {section === 'vouchers' && (
        <VouchersPanel
          {...deps}
          timeZone={timeZone}
          creating={creating}
          onCloseCreation={() => setCreating(false)}
          rights={{ create: can('pricing.voucher.create'), update: can('pricing.voucher.update') }}
        />
      )}
    </YStack>
  );
}
