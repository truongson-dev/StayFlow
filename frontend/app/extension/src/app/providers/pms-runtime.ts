import { accommodationConfig } from '../config';
import { queryActiveTab } from '../../shared/platform';
import { browser } from 'wxt/browser';
import { identityQueryOptions } from '@repo/entities/session';
import type { PmsSyncControl, PmsSyncState } from '@repo/features/sync-pms';
import type { Message } from '@repo/shared/i18n';
import type { AppRuntime } from './runtime';
import { PmsError, resolvePmsOrigin } from '@repo/entities/pms';

export function createPmsRuntime(runtime: AppRuntime): PmsSyncControl {
  async function request(message: Record<string, unknown>) {
    const response = (await browser.runtime.sendMessage(message)) as
      { ok?: boolean; error?: Message; state?: PmsSyncState } | undefined;
    if (!response?.ok) throw new PmsError(response?.error ?? { key: 'Không kết nối được bộ đồng bộ PMS' });
    return response;
  }
  let bound = false;
  let disposed = false;
  const syncSession = async () => {
    const generation = runtime.resources.generation;
    const state = runtime.sessionStore.getState();
    if (state.credentialKind === 'guest') return;
    if (!state.session) {
      if (bound) {
        bound = false;
        return request({ type: 'PMS_SESSION', scope: null, token: null });
      }
      return;
    }
    const identity = await runtime.queryClient.ensureQueryData(
      identityQueryOptions(runtime.client, String(state.scopeId)),
    );
    const current = runtime.sessionStore.getState();
    if (
      disposed ||
      runtime.resources.generation !== generation ||
      current.scopeId !== state.scopeId ||
      !current.session
    )
      throw new PmsError({ key: 'Phiên đăng nhập đã thay đổi' });
    const accommodationId =
      identity.type === 'STAFF' ? identity.accommodationId : identity.type === 'OWNER' ? accommodationConfig.id : null;
    if (!accommodationId) throw new PmsError({ key: 'Phiên đăng nhập không có cơ sở làm việc' });
    bound = true;
    return request({
      type: 'PMS_SESSION',
      scope: JSON.stringify([identity.type, identity.id, accommodationId]),
      accommodationId,
      token: current.session.accessToken,
    });
  };
  const unsubscribeSession = runtime.sessionStore.subscribe(() => {
    void syncSession().catch(runtime.reportError);
  });
  runtime.resources.register({
    kind: 'workflow',
    dispose: () => {
      disposed = true;
      unsubscribeSession();
    },
    stop: async () => {
      if (bound || runtime.sessionStore.getState().credentialKind === 'human') {
        bound = false;
        await request({ type: 'PMS_SESSION', scope: null, token: null });
      }
    },
  });
  const ready = () => {
    if (
      runtime.isTransitioning ||
      runtime.sessionStore.getState().credentialKind !== 'human' ||
      !runtime.getSessionScope()
    )
      throw new PmsError({ key: 'Phiên đăng nhập chưa sẵn sàng' });
  };
  /** Host access to the PMS origin, asked from the person's press: the only origin DiAgent may read. */
  const allow = async (url: string) => {
    const resolution = resolvePmsOrigin(url);
    if (!resolution.ok) throw new PmsError(resolution.error);
    const granted = await browser.permissions.request({ origins: [`${resolution.origin}/*`] });
    if (!granted) throw new PmsError({ key: 'Cần cho phép truy cập PMS để đồng bộ' });
  };
  const send = async (message: Record<string, unknown>) => {
    ready();
    await syncSession();
    await request(message);
  };
  return {
    async arm(abilities, timeZone) {
      await send({ type: 'PMS_AGENT_ARM', ...abilities, timeZone });
    },
    async openLogin(loginUrl) {
      ready();
      await allow(loginUrl);
      await send({ type: 'PMS_AGENT_OPEN_LOGIN', url: loginUrl });
    },
    async showPms() {
      await send({ type: 'PMS_AGENT_SHOW' });
    },
    async candidate() {
      const tab = await queryActiveTab();
      if (tab?.id === undefined || !tab.url || !/^https?:$/.test(new URL(tab.url).protocol)) return null;
      return { id: tab.id, title: tab.title ?? '', url: tab.url };
    },
    async connect(tab) {
      ready();
      await allow(tab.url);
      await send({ type: 'PMS_AGENT_CONNECT', tabId: tab.id });
    },
    async confirm() {
      await send({ type: 'PMS_AGENT_CONFIRM' });
    },
    async relearn() {
      await send({ type: 'PMS_AGENT_RELEARN' });
    },
    async syncNow() {
      await send({ type: 'PMS_AGENT_SYNC' });
    },
    async stop() {
      await request({ type: 'PMS_STOP' });
    },
    async read() {
      if (runtime.sessionStore.getState().credentialKind !== 'human')
        throw new PmsError({ key: 'Phiên đăng nhập chưa sẵn sàng' });
      await syncSession();
      const response = await request({ type: 'PMS_GET_STATE' });
      if (!response.state) throw new PmsError({ key: 'Không đọc được trạng thái đồng bộ' });
      return response.state;
    },
    subscribe(listener) {
      const receive = (message: unknown) => {
        if (message && typeof message === 'object' && 'type' in message && message.type === 'PMS_STATE_CHANGED')
          listener();
      };
      browser.runtime.onMessage.addListener(receive);
      return () => browser.runtime.onMessage.removeListener(receive);
    },
  };
}
