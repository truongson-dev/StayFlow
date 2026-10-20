import type { ReactNode } from 'react';
import { YStack } from 'tamagui';
import { Text } from './typography';

interface StayQrPaperProps {
  hotelName?: string;
  greeting?: string;
  room?: string;
  roomType?: string;
  heading: string;
  qr: ReactNode;
  instructions?: { title: string; detail: string };
  expiry?: { label: string; value: string };
  stayCode?: string;
  note: string;
  message?: string;
  className?: string;
}

/** The sheet a guest receives with a room's service QR. Copy and data come translated from the app that prints it. */
export function StayQrPaper({
  hotelName,
  greeting,
  room,
  roomType,
  heading,
  qr,
  instructions,
  expiry,
  stayCode,
  note,
  message,
  className,
}: StayQrPaperProps) {
  return (
    <YStack
      className={className}
      backgroundColor="$surfaceWhiteLiteral"
      padding={24}
      minHeight={560}
      alignItems="center"
      gap={12}
    >
      <YStack width="100%" alignItems="center" gap={6} paddingBottom={14} borderBottomWidth={1} borderColor="$primary">
        {hotelName && (
          <Text fontSize={18} lineHeight={24} fontWeight="700" textAlign="center">
            {hotelName}
          </Text>
        )}
        {greeting && (
          <Text muted fontSize={12} textAlign="center">
            {greeting}
          </Text>
        )}
      </YStack>
      <YStack alignItems="center" gap={4}>
        {room && (
          <Text fontSize={26} lineHeight={32} fontWeight="700">
            {room}
          </Text>
        )}
        {roomType && (
          <Text muted fontSize={12} textAlign="center">
            {roomType}
          </Text>
        )}
      </YStack>
      <Text fontSize={17} fontWeight="600" textAlign="center">
        {heading}
      </Text>
      {qr}
      {instructions && (
        <YStack gap={4} alignItems="center">
          <Text fontSize={13} fontWeight="600" textAlign="center">
            {instructions.title}
          </Text>
          <Text muted fontSize={12} lineHeight={18} textAlign="center">
            {instructions.detail}
          </Text>
        </YStack>
      )}
      <YStack width="100%" alignItems="center" gap={5} paddingTop={14} borderTopWidth={1} borderColor="$borderColor">
        {expiry && (
          <>
            <Text muted fontSize={11}>
              {expiry.label}
            </Text>
            <Text fontSize={14} fontWeight="600">
              {expiry.value}
            </Text>
          </>
        )}
        {stayCode && (
          <Text muted fontSize={11}>
            {stayCode}
          </Text>
        )}
        <Text muted fontSize={11} textAlign="center">
          {note}
        </Text>
      </YStack>
      {message && (
        <Text fontSize={12} textAlign="center">
          {message}
        </Text>
      )}
      <Text marginTop="auto" paddingTop={6} muted fontSize={10}>
        Powered by StayFlow
      </Text>
    </YStack>
  );
}
