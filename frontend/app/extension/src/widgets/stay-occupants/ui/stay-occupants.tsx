import { Button, Clipboard, CompactChatAvatar, Text, XStack, YStack } from '@di/ui';
import { managedOccupantLabel } from '@repo/entities/reservation';
import { translateMessage, translateUi } from '@/shared/lib';

export interface StayOccupant {
  id: string;
  fullName: string | null;
  erased: boolean;
  ageGroup: 'ADULT' | 'CHILD' | null;
  isPrimary: boolean;
}

/** Only people actually admitted to this stay, never every person in its declaration group. */
export function StayOccupants({
  occupants,
  canReadNames,
  onViewDocuments,
}: {
  occupants: StayOccupant[];
  canReadNames: boolean;
  onViewDocuments?: (identityId: string) => void;
}) {
  return (
    <YStack gap={0}>
      {occupants.map((person, index) => {
        const label = managedOccupantLabel(person, canReadNames, { key: 'Khách lưu trú' });
        const name = label.name ?? translateMessage(label.missing);
        return (
          <XStack
            key={person.id}
            gap={12}
            alignItems="center"
            paddingVertical={14}
            borderTopWidth={index ? 1 : 0}
            borderColor="$operationsBorderThemed"
          >
            <CompactChatAvatar name={name} size={44} />
            <YStack flex={1} minWidth={0} gap={2}>
              {/* The tag wraps below a long name instead of squeezing it mid-word. */}
              <XStack flexWrap="wrap" alignItems="center" columnGap={8} rowGap={4}>
                <Text fontSize={16} fontWeight="600" flexShrink={1} minWidth={0}>
                  {name}
                </Text>
                {person.isPrimary && (
                  <YStack
                    flexShrink={0}
                    paddingHorizontal={8}
                    paddingVertical={1}
                    borderWidth={1}
                    borderColor="$primary"
                    borderRadius={6}
                  >
                    <Text fontSize={12} lineHeight={18} fontWeight="600" color="$primary" whiteSpace="nowrap">
                      {translateUi('Đại diện')}
                    </Text>
                  </YStack>
                )}
              </XStack>
              {person.ageGroup && (
                <Text fontSize={13} color="$operationsTextMutedThemed">
                  {translateUi(person.ageGroup === 'CHILD' ? 'Trẻ em' : 'Người lớn')}
                </Text>
              )}
            </YStack>
            {onViewDocuments && (
              <Button intent="ghost" compactAction onPress={() => onViewDocuments(person.id)}>
                <Clipboard size={18} color="$actionTextThemed" />
                {translateUi('Xem giấy tờ')}
              </Button>
            )}
          </XStack>
        );
      })}
    </YStack>
  );
}
