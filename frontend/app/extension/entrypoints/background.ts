import { defineBackground } from 'wxt/utils/define-background';
import { browser } from 'wxt/browser';
import {
  installClientErrorBackground,
  installPmsBackground,
  installNotificationBackground,
  registerExtensionUpdateEvents,
} from '../src/app/background';
export default defineBackground(() => {
  installClientErrorBackground();
  registerExtensionUpdateEvents();
  installPmsBackground();
  installNotificationBackground();
  void browser.sidePanel.setPanelBehavior({ openPanelOnActionClick: true });
});
