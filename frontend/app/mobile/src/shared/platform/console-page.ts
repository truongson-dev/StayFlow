import { Linking } from 'react-native';

export async function openConsolePage(url: string): Promise<void> {
  await Linking.openURL(url);
}
