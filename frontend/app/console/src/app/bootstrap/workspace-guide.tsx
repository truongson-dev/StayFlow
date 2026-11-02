import type { useRouter } from 'next/navigation';
import { OnboardingGuide, ToastNotice } from '@di/ui';
import { useConsoleText } from '@/shared/i18n';
import type { ConsoleRuntime } from '../providers/runtime';
import type { ConsoleGuide } from './use-console-guide';

/** The tour overlay; a step opens its screen only when nothing is being saved or edited there. */
export function WorkspaceGuide({
  runtime,
  sessionScope,
  router,
  path,
  tourPosition,
  guide,
}: {
  runtime: ConsoleRuntime;
  sessionScope: string;
  router: ReturnType<typeof useRouter>;
  /** The screen on show. */
  path: string;
  tourPosition: number | null;
  guide: ConsoleGuide;
}) {
  const { sourceTourSteps, tourSteps, onboarding, editedForms, setGuideBlocked } = guide;
  const selectGuideStep = (position: number, resume = false) => {
    const step = sourceTourSteps[position];
    if (!step || runtime.getScope() !== sessionScope) return;
    if (step.destination && path !== step.destination) {
      if (
        runtime.queryClient.isMutating() > 0 ||
        document.querySelector('dialog[open]:not([data-onboarding-guide])') ||
        Array.from(document.forms).some((form) => editedForms.current.has(form))
      ) {
        onboarding.pause();
        setGuideBlocked((value) => value + 1);
        return;
      }
      // Every destination came from the current authorized menu; no IDs or mutation routes are invented.
      router.push(step.destination, { scroll: false });
    }
    if (resume) onboarding.resume();
    else onboarding.jump(position);
  };
  return (
    <OnboardingGuide
      position={tourPosition}
      onNext={() => selectGuideStep((onboarding.position ?? -1) + 1)}
      onBack={() => {
        if ((onboarding.position ?? -1) <= 0) onboarding.back();
        else selectGuideStep(onboarding.position! - 1);
      }}
      onPause={onboarding.pause}
      onSelectStep={selectGuideStep}
      resumePosition={onboarding.resumePosition}
      onResume={() => selectGuideStep(onboarding.resumePosition ?? 0, true)}
      onSkip={onboarding.skip}
      onComplete={onboarding.complete}
      steps={tourSteps}
    />
  );
}

/** Why the tour stopped: an unsaved form in the way, or its progress could not be saved. */
export function GuideNotices({ guide }: { guide: ConsoleGuide }) {
  const { t } = useConsoleText();
  const { guideBlocked, onboarding } = guide;
  return (
    <>
      {guideBlocked > 0 && (
        <ToastNotice tone="info" eventKey={guideBlocked}>
          {t('Lưu hoặc đóng biểu mẫu đang nhập trước khi tiếp tục hướng dẫn.')}
        </ToastNotice>
      )}
      {onboarding.saveFailed && (
        <ToastNotice
          tone="error"
          eventKey={onboarding.saveError}
          action={{ label: t('Thử lại'), onPress: onboarding.retrySave }}
        >
          {t('Chưa lưu được trạng thái hướng dẫn.')}
        </ToastNotice>
      )}
    </>
  );
}
