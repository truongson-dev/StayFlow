import { createStore } from 'zustand/vanilla';
import {
  clearOnboardingProgress,
  readOnboardingProgress,
  writeOnboardingProgress,
  type OnboardingProgress,
  type SavedOnboardingProgress,
} from './onboarding-progress';

type Step = { id: string };
type GuideState = { position: number | null; replaying: boolean; resumePosition: number | null };

/** Local navigation never performs an operational action or decides the server's terminal preference. */
export function createOnboardingGuide({
  steps,
  progress,
  isCurrent,
}: {
  steps?: readonly Step[];
  progress?: OnboardingProgress;
  isCurrent: () => boolean;
}) {
  const store = createStore<GuideState>(() => ({ position: null, replaying: false, resumePosition: null }));
  let stepIds = steps?.map((step) => step.id);
  let initialized = false;
  let generation = 0;
  let resume: SavedOnboardingProgress | null = null;
  const valid = (position: number) => Number.isInteger(position) && position >= 0 && !!stepIds?.[position];
  const savedPosition = (record: SavedOnboardingProgress) =>
    record.stepId === null ? -1 : (stepIds?.indexOf(record.stepId) ?? -1);
  function show(position: number, replaying: boolean) {
    generation++;
    initialized = true;
    resume = { version: 1, stepId: position < 0 ? null : (stepIds?.[position] ?? null), replaying };
    store.setState({ position, replaying, resumePosition: position });
    if (progress) void writeOnboardingProgress(progress, resume);
  }
  function overview(replaying: boolean) {
    generation++;
    initialized = true;
    store.setState({ position: -1, replaying, resumePosition: resume ? savedPosition(resume) : null });
  }
  return {
    store,
    async offer(seen: boolean) {
      if (!isCurrent()) return;
      if (initialized) {
        if (seen && !store.getState().replaying) {
          generation++;
          resume = null;
          store.setState({ position: null, replaying: false, resumePosition: null });
          if (progress) void clearOnboardingProgress(progress);
        }
        return;
      }
      initialized = true;
      const revision = generation;
      let record = progress ? await readOnboardingProgress(progress, stepIds) : null;
      if (!isCurrent() || revision !== generation) {
        if (revision === generation) initialized = false;
        return;
      }
      if (record?.stepId !== null && record?.stepId !== undefined && !stepIds?.includes(record.stepId)) {
        record = null;
        if (progress) void clearOnboardingProgress(progress);
      }
      if (record && (!seen || record.replaying)) {
        resume = record;
        store.setState({ position: null, replaying: record.replaying, resumePosition: savedPosition(record) });
      } else {
        if (record && progress) void clearOnboardingProgress(progress);
        store.setState({ position: seen ? null : -1, replaying: false, resumePosition: null });
      }
    },
    setSteps(next?: readonly Step[]) {
      const ids = next?.map((step) => step.id);
      if (JSON.stringify(ids) === JSON.stringify(stepIds)) return;
      const current = store.getState();
      const visibleId = current.position === null || current.position < 0 ? null : stepIds?.[current.position];
      stepIds = ids;
      if (!isCurrent()) return;
      if (current.position !== null && visibleId) {
        show(stepIds?.includes(visibleId) ? stepIds.indexOf(visibleId) : -1, current.replaying);
      } else if (resume) {
        if (resume.stepId !== null && !stepIds?.includes(resume.stepId)) {
          resume = { ...resume, stepId: null };
          if (progress) void writeOnboardingProgress(progress, resume);
        }
        store.setState({ resumePosition: savedPosition(resume) });
      }
    },
    next() {
      const current = store.getState();
      if (!isCurrent() || current.position === null) return;
      const last = stepIds === undefined ? Infinity : stepIds.length - 1;
      show(Math.min(last, current.position + 1), current.replaying);
    },
    back() {
      const current = store.getState();
      if (!isCurrent() || current.position === null) return;
      if (current.position <= 0) overview(current.replaying);
      else show(current.position - 1, current.replaying);
    },
    jump(position: number) {
      const current = store.getState();
      if (isCurrent() && current.position !== null && valid(position)) show(position, current.replaying);
    },
    pause() {
      const current = store.getState();
      if (!isCurrent() || current.position === null) return;
      if (current.position !== -1 || !resume) show(current.position, current.replaying);
      store.setState({ position: null });
    },
    resume() {
      if (isCurrent() && resume) show(savedPosition(resume), resume.replaying);
    },
    replay(position = -1) {
      if (!isCurrent()) return;
      if (valid(position)) show(position, true);
      else overview(true);
    },
    finish(): { replaying: boolean } | null {
      const current = store.getState();
      if (!isCurrent() || current.position === null) return null;
      generation++;
      initialized = true;
      resume = null;
      store.setState({ position: null, replaying: false, resumePosition: null });
      if (progress) void clearOnboardingProgress(progress);
      return { replaying: current.replaying };
    },
  };
}
