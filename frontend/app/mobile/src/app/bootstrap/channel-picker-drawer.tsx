import type { RefObject } from 'react';
import { Animated, Pressable } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Stack } from '@di/ui';
import type { Channel } from '@repo/entities/conversation';
import { ChannelsPage } from '../../pages/channels';
import type { ChannelPicker } from './use-channel-picker';
import type { useCommunication } from './use-communication';
import type { WorkspaceDependencies } from './workspace-context';
import type { Screen } from './workspace-screen';

/** The channel drawer over the workspace; picking a channel joins it before its conversation opens. */
export function ChannelPickerDrawer({
  picker,
  dependencies,
  communication,
  workspaceReadyRef,
  open,
}: {
  picker: ChannelPicker;
  dependencies: WorkspaceDependencies;
  communication: ReturnType<typeof useCommunication>;
  workspaceReadyRef: RefObject<boolean>;
  open: (next: Screen) => void;
}) {
  const { bottom } = useSafeAreaInsets();

  async function openChannel(channel: Channel) {
    if (!workspaceReadyRef.current) return;
    picker.setOpen(false);
    picker.setError(null);
    open({
      name: 'opening',
      title: channel.name,
      variant: 'chat',
      resolve: async (signal) => {
        await communication.open(channel, signal);
        return { name: 'channel', channel };
      },
    });
  }
  // Clear the 76px navigation row, its 24px crest, and the popup's rounded pointer.
  const popupBottom = Math.max(bottom, 8) + 76 + 24 + 4;

  return (
    <Stack position="absolute" top={0} left={0} right={0} bottom={0} zIndex={20} overflow="visible">
      <Pressable style={{ flex: 1, backgroundColor: 'rgba(10, 24, 45, 0.38)' }} onPress={() => picker.setOpen(false)}>
        <Stack
          flex={1}
          justifyContent="flex-end"
          alignItems="center"
          paddingHorizontal={16}
          paddingBottom={popupBottom}
        >
          <Animated.View
            style={{
              width: '100%',
              maxWidth: 420,
              height: '52%',
              minHeight: 260,
              maxHeight: 440,
              overflow: 'visible',
              transform: [{ translateY: picker.translateY }],
            }}
          >
            <Stack
              position="absolute"
              left={0}
              right={0}
              top={0}
              bottom={0}
              backgroundColor="$surfaceWhiteThemed"
              borderRadius={22}
              overflow="hidden"
              zIndex={1}
            >
              <Pressable style={{ flex: 1 }} onPress={(event) => event.stopPropagation()}>
                <ChannelsPage
                  dependencies={dependencies}
                  activeChannel={communication.internal?.channel}
                  busy={communication.busy}
                  error={picker.error}
                  onClose={() => picker.setOpen(false)}
                  onDragMove={picker.move}
                  onDragEnd={picker.release}
                  onOpen={(channel) => {
                    void openChannel(channel);
                  }}
                />
              </Pressable>
            </Stack>
            <Stack
              position="absolute"
              bottom={-9}
              alignSelf="center"
              width={18}
              height={18}
              borderRadius={5}
              backgroundColor="$surfaceWhiteThemed"
              transform={[{ rotate: '45deg' }]}
              zIndex={0}
            />
          </Animated.View>
        </Stack>
      </Pressable>
    </Stack>
  );
}
