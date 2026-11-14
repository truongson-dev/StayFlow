import { browser } from 'wxt/browser';
import { PmsError, pmsErrorDetail } from '@repo/entities/pms';
import { createPmsAgent } from './pms-agent';
import { createPmsNavigationWorker } from './pms-navigation';

const SESSION_MESSAGES = ['PMS_SESSION', 'PMS_STOP', 'PMS_GET_STATE'];
/** A free-goal navigation run and its state, which the navigation browser verification drives; no screen uses it. */
const NAVIGATION_MESSAGES = ['PMS_NAVIGATE', 'PMS_NAVIGATION_STATE'];
const AGENT_MESSAGES = [
  'PMS_AGENT_ARM',
  'PMS_AGENT_OPEN_LOGIN',
  'PMS_AGENT_SHOW',
  'PMS_AGENT_CONNECT',
  'PMS_AGENT_CONFIRM',
  'PMS_AGENT_RELEARN',
  'PMS_AGENT_SYNC',
];

/**
 * The worker owns DiAgent's runs (and the navigation diagnostics run) so closing the panel does not end them. Bearers
 * stay in memory. One run at a time across both.
 */
export function installPmsBackground() {
  let credentials: { scope: string; token: string; accommodationId: string } | null = null;
  let stopping: Promise<void> | null = null;
  const running = () => !!(navigation.running() || agent.running() || stopping);
  const publish = () => {
    void browser.runtime.sendMessage({ type: 'PMS_STATE_CHANGED' }).catch(() => undefined);
  };
  const navigation = createPmsNavigationWorker(() => credentials, publish);
  const agent = createPmsAgent(() => credentials, publish);
  function stop() {
    if (stopping) return stopping;
    stopping = Promise.all([navigation.stop(), agent.stop()])
      .then(() => undefined)
      .finally(() => {
        stopping = null;
        publish();
      });
    return stopping;
  }
  const endSession = async () => {
    credentials = null;
    await stop();
    navigation.clear();
    agent.clear();
  };
  browser.runtime.onMessage.addListener((message: unknown, sender, reply) => {
    if (!message || typeof message !== 'object' || !('type' in message)) return;
    const input = message as Record<string, unknown>;
    // Only our extension UI may start runs or supply session credentials.
    if (sender.id !== browser.runtime.id || !sender.url?.startsWith(browser.runtime.getURL('/'))) return;
    const type = String(input.type);
    if (![...SESSION_MESSAGES, ...NAVIGATION_MESSAGES, ...AGENT_MESSAGES].includes(type)) return;
    void (async () => {
      if (input.type === 'PMS_GET_STATE') {
        if (!credentials) throw new PmsError({ key: 'Phiên đăng nhập không còn hiệu lực' });
        const scope = credentials.scope;
        const value = await agent.state();
        if (scope !== credentials?.scope) throw new PmsError({ key: 'Phiên đăng nhập đã thay đổi' });
        return { ok: true, state: { ...value, running: running() } };
      }
      if (input.type === 'PMS_NAVIGATION_STATE') return { ok: true, state: { navigation: navigation.state() } };
      if (input.type === 'PMS_STOP') {
        await stop();
        return { ok: true };
      }
      if (input.type === 'PMS_SESSION') {
        if (
          typeof input.token !== 'string' ||
          typeof input.scope !== 'string' ||
          typeof input.accommodationId !== 'string' ||
          !input.accommodationId
        ) {
          await endSession();
        } else {
          if (
            credentials &&
            (credentials.scope !== input.scope || credentials.accommodationId !== input.accommodationId)
          )
            await endSession();
          credentials = { scope: input.scope, token: input.token, accommodationId: input.accommodationId };
        }
        return { ok: true };
      }
      if (!credentials) throw new PmsError({ key: 'Phiên đăng nhập không còn hiệu lực' });
      if (type === 'PMS_AGENT_ARM') {
        await agent.arm(input);
        return { ok: true };
      }
      if (type === 'PMS_AGENT_OPEN_LOGIN') {
        await agent.openLogin(input);
        return { ok: true };
      }
      if (type === 'PMS_AGENT_SHOW') {
        await agent.showPms();
        return { ok: true };
      }
      if (running()) throw new PmsError({ key: 'Hãy dừng phiên đồng bộ đang chạy trước' });
      if (type === 'PMS_AGENT_CONNECT') await agent.connect(input);
      else if (type === 'PMS_AGENT_CONFIRM') await agent.confirm();
      else if (type === 'PMS_AGENT_RELEARN') await agent.relearn();
      else if (type === 'PMS_AGENT_SYNC') await agent.syncNow();
      else await navigation.start(input);
      return { ok: true };
    })().then(reply, (error) => reply({ ok: false, error: pmsErrorDetail(error) }));
    return true;
  });
}
