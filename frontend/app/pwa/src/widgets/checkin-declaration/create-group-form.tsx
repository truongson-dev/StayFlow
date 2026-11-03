import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import {
  LoadFailedState,
  Button,
  ArrowLeft,
  Card,
  DateRangePicker,
  FieldGroup,
  FormScope,
  GroupPaymentPicker,
  MobileTabBar,
  Clipboard,
  Users,
  Input,
  Spinner,
  Text,
  ToastNotice,
  XStack,
  YStack,
  afterPaint,
  formArray,
  useForm,
  type DateRange,
} from '@di/ui';
import {
  CheckinJourneyIllustration,
  CheckinStepIllustration,
  GroupPaymentIllustration,
} from '@di/ui/checkin-journey.web';
import {
  checkinOptionsQueryOptions,
  otaSourceSchema,
  currentStayPurposes,
  groupPaymentModeOptions,
  stayPurposeDetailIssue,
  type CreatedCheckinGroup,
  type GroupPaymentMode,
  type OtaSource,
  type StayPurpose,
  emptyPersonDraft,
  type PersonDraft,
  type PersonDraftField,
  type PersonRole,
} from '@repo/entities/checkin-group';
import {
  createCheckinGroupMutationOptions,
  isDeclarationStayValid,
  emptyDeclarationParty,
  savePartyPerson,
  findPartyDuplicate,
  removePartyMember,
  partyPeople,
  applyScannedPerson,
  type PartyTarget,
  type PartySave,
  asksDeclarationPayment,
  declarationPaymentFieldErrors,
  declarationPaymentFieldOrder,
  declarationPeopleFieldErrors,
  declarationTripFieldErrors,
  declarationTripFieldOrder,
} from '@repo/features/declare-checkin-group';
import { guestTermsFieldErrors, guestTermsFieldOrder } from '@repo/features/accept-guest-terms';
import type { HttpClient } from '@repo/shared/api';
import { translateFieldErrors } from '@repo/shared/lib';
import { createCheckinSubmissionKey } from '@/shared/platform';
import { describeRequestError, useGuestText } from '@/shared/lib';
import { DeclarationField } from './declaration-field';
import { groupPaymentScenes, otaSourceLabels, purposeLabels } from './labels';
import { PersonForm } from './person-form';
import { ScannedPersonReview } from './scanned-person-review';
import { CitizenScan } from './citizen-scan';
import { progress, progressSteps, type Screen } from './journey';
import {
  personQuestions,
  questionFields,
  questionForIssues,
  type PersonQuestion,
  type OptionalPersonField,
} from './person-questions';
import { DraftMemberDetails, DraftMembersPanel } from './members-panel';
import { ContentDialog } from '@di/ui/option-dialog.web';
import { SelectPopover } from '@di/ui/select-popover.web';
import { intlLocale } from '@repo/shared/i18n';
import { formatBusinessDate } from '@repo/shared/lib';
import { RoomPreferencePicker } from './room-preference-picker';

const personDraftKey = (target: PartyTarget) => (typeof target === 'string' ? target : `member:${target.memberId}`);
const samePersonDraft = (left: PersonDraft, right: PersonDraft) =>
  (Object.keys({ ...left, ...right }) as (keyof PersonDraft)[]).every((field) => left[field] === right[field]);
const personScreens: readonly Screen[] = ['method', 'scan', 'identity', 'contact'];
/** Every field of one declared person, in the order its questions ask them. */
const personFields = [
  'fullName',
  'dateOfBirth',
  'nationality',
  'gender',
  'documentType',
  'documentNumber',
  'stayPurposeDetail',
  'stayPurpose',
  'address',
  'phone',
  'email',
  'relation',
] as const satisfies readonly PersonDraftField[];
const contactFields: readonly PersonDraftField[] = ['phone', 'email', 'relation'];
/** The question that asks a person field. */
const questionOf = (field: PersonDraftField): PersonQuestion =>
  field === 'documentType'
    ? 'document'
    : field === 'stayPurpose'
      ? 'reason'
      : questionForIssues({ [field]: 'invalid' });

/** One decision per screen. All people and camera data stay in memory until final confirmation. */
export function CreateGroupForm({
  client,
  accommodationId,
  onCreated,
  welcomeTerms,
  canStart,
  onStartTerms,
}: {
  client: HttpClient;
  accommodationId: string;
  onCreated: (created: CreatedCheckinGroup) => Promise<void>;
  welcomeTerms?: ReactNode;
  canStart: boolean;
  onStartTerms: () => void;
}) {
  const { t, message, locale } = useGuestText();
  const options = useQuery(checkinOptionsQueryOptions(client, accommodationId));
  const [screen, setScreen] = useState<Screen>('welcome');
  const [tab, setTab] = useState<'checkin' | 'members'>('checkin');
  const [returnToMembers, setReturnToMembers] = useState(false);
  const [selectingStay, setSelectingStay] = useState(false);
  const [stay, setStay] = useState<DateRange | null>(null);
  const [purpose, setPurpose] = useState<StayPurpose | ''>('');
  const [purposeDetail, setPurposeDetail] = useState('');
  const [roomType, setRoomType] = useState('');
  const [otaSource, setOtaSource] = useState<OtaSource | '' | null>('');
  const [paymentMode, setPaymentMode] = useState<GroupPaymentMode | null>(null);
  const [party, setParty] = useState(emptyDeclarationParty);
  const { representative, members } = partyPeople(party);
  const asksPayment = asksDeclarationPayment({
    hotelAsks: !!options.data?.asksGroupPayment,
    companions: members.length,
  });
  const [editingTarget, setEditingTarget] = useState<PartyTarget>('representative');
  const [partyFailure, setPartyFailure] = useState<Extract<PartySave, { ok: false }> | null>(null);
  const [duplicateScan, setDuplicateScan] = useState<Extract<PartySave, { reason: 'duplicate' }> | null>(null);
  const [viewDuplicate, setViewDuplicate] = useState(false);
  const [editing, setEditing] = useState(-1);
  const [draft, setDraft] = useState(emptyPersonDraft);
  const [personQuestion, setPersonQuestion] = useState<PersonQuestion>('name');
  const [optionalField, setOptionalField] = useState<OptionalPersonField>('phone');
  const pendingQuestions = useRef(new Map<string, PersonQuestion>());
  const pendingScans = useRef(new Map<string, boolean>());
  // Unfinished edits stay separate from the validated party and only in this mounted form.
  const pendingDrafts = useRef(new Map<string, PersonDraft>());
  const [pendingNotice, setPendingNotice] = useState(false);
  const [scanned, setScanned] = useState(false);
  const heading = useRef<HTMLDivElement>(null);
  const stayField = useRef<HTMLElement | null>(null);
  const submitting = useRef(false);
  const submission = useMemo(
    () => createCheckinGroupMutationOptions({ client, accommodationId, newRequestKey: createCheckinSubmissionKey }),
    [client, accommodationId],
  );
  const create = useMutation({
    ...submission,
    onSuccess: onCreated,
    onSettled: () => {
      submitting.current = false;
    },
  });
  const today = options.data?.today;
  const errorDetail = create.isError ? describeRequestError(create.error) : null;
  const validStay = Boolean(
    options.data && isDeclarationStayValid(stay, options.data.today, options.data.maxCheckInDate),
  );
  const role = editing === -1 ? 'REPRESENTATIVE' : 'MEMBER';
  const chosenRoom = options.data?.roomTypes.find((room) => room.id === roomType);
  // R7-console-07: one refusal per attempt, the first field to fix in reading order, never a stack of toasts.
  const preferenceIssue = !purpose
    ? 'purpose'
    : purpose === 'other' && stayPurposeDetailIssue(purpose, purposeDetail)
      ? 'purposeDetail'
      : roomType && !chosenRoom
        ? 'roomType'
        : otaSource === ''
          ? 'otaSource'
          : null;
  // The whole declaration is one form: trip answers, then each person (the one being edited reads its draft).
  const editingKey = personDraftKey(editingTarget);
  const editingPerson = personScreens.includes(screen);
  const personKeys = [
    'representative',
    ...party.members.map((member) => personDraftKey({ memberId: member.id })),
    ...(editingPerson && editingKey === 'new' ? ['new'] : []),
  ];
  const people = formArray('people', personKeys, personFields);
  const peopleToCheck = personKeys.flatMap((key) => {
    const person =
      editingPerson && key === editingKey
        ? draft
        : key === 'representative'
          ? representative
          : party.members.find((member) => personDraftKey({ memberId: member.id }) === key)?.person;
    const role: PersonRole = key === 'representative' ? 'REPRESENTATIVE' : 'MEMBER';
    return person ? [{ key, person, role }] : [];
  });
  const fieldErrors = translateFieldErrors(
    {
      ...guestTermsFieldErrors(canStart),
      ...declarationTripFieldErrors({
        selectingStay,
        stayChosen: !!stay,
        stayValid: validStay,
        purpose,
        purposeDetail,
        roomTypeGone: !!roomType && !chosenRoom,
      }),
      ...(today ? declarationPeopleFieldErrors(peopleToCheck, personFields, today, people.name) : {}),
      ...declarationPaymentFieldErrors({ asked: asksPayment, paymentMode }),
    },
    message,
  );
  // A document already in the party is reported by the party validator when saving; it does not block a step.
  const duplicateMessage =
    partyFailure?.reason === 'duplicate'
      ? t('Giấy tờ này đã có trong đoàn: {0}. Vui lòng sửa người đã có.', partyFailure.name)
      : null;
  const declarationFields = [...guestTermsFieldOrder, ...declarationTripFieldOrder, ...people.order];
  const form = useForm<string>({
    errors: fieldErrors,
    order: [...declarationFields, ...declarationPaymentFieldOrder],
    server: duplicateMessage ? { field: people.name(editingKey, 'documentNumber'), message: duplicateMessage } : null,
    busy: create.isPending,
    reveal: (field) => revealField(field),
  });
  // The dates screen is this component's own markup, outside the scope it provides: register it directly.
  const { register } = form.scope;
  const onDates = screen === 'dates';
  useEffect(() => {
    if (!onDates) return;
    return register('stay', {
      focus: () =>
        stayField.current
          ?.querySelector<HTMLElement>('input:not([disabled]), button:not([disabled])')
          ?.focus({ preventScroll: true }),
    });
  }, [register, onDates]);
  const personField = (field: PersonDraftField) => people.name(editingKey, field);
  const personError = (field: PersonDraftField) => form.error(personField(field));
  const changeDraft = (next: PersonDraft) => {
    setDraft(next);
    if (partyFailure?.reason === 'duplicate' && today) {
      const result = savePartyPerson(party, editingTarget, next, today);
      setPartyFailure(!result.ok && result.reason === 'duplicate' ? result : null);
    }
  };
  const currentStep =
    editing !== -1 && ['method', 'scan', 'identity', 'contact'].includes(screen)
      ? progress.companions
      : progress[screen];
  /** Moves to a screen; `keepAttempt` when a refused submit opens the screen of the field it focuses. */
  const go = (next: Screen, keepAttempt = false) => {
    if (!keepAttempt) form.reset();
    setPartyFailure(null);
    setDuplicateScan(null);
    setViewDuplicate(false);
    setPendingNotice(false);
    setTab('checkin');
    setScreen(next);
  };
  useEffect(() => {
    heading.current?.focus({ preventScroll: true });
  }, [screen, personQuestion]);
  const baselineDraft = (key: string) =>
    key === 'representative'
      ? representative
      : key === 'new'
        ? emptyPersonDraft()
        : party.members.find((member) => personDraftKey({ memberId: member.id }) === key)?.person;
  const rememberDraft = () => {
    if (!personScreens.includes(screen)) return;
    const key = personDraftKey(editingTarget);
    const baseline = baselineDraft(key);
    if (baseline && !samePersonDraft(draft, baseline)) {
      pendingDrafts.current.set(key, draft);
      pendingQuestions.current.set(key, personQuestion);
      pendingScans.current.set(key, scanned);
    } else {
      pendingDrafts.current.delete(key);
      pendingQuestions.current.delete(key);
      pendingScans.current.delete(key);
    }
  };
  const editPerson = (index: number, keepAttempt = false) => {
    if (!canStart) {
      go('welcome');
      return;
    }
    rememberDraft();
    const target: PartyTarget =
      index === -1 ? 'representative' : party.members[index] ? { memberId: party.members[index].id } : 'new';
    setEditing(index);
    setEditingTarget(target);
    setDraft(
      pendingDrafts.current.get(personDraftKey(target)) ??
        (index === -1 ? representative : (members[index] ?? emptyPersonDraft())),
    );
    const question = pendingQuestions.current.get(personDraftKey(target)) ?? 'name';
    setPersonQuestion(question);
    setScanned(pendingScans.current.get(personDraftKey(target)) ?? false);
    go(
      index === -1 && !representative.fullName && !pendingDrafts.current.has(personDraftKey(target))
        ? 'method'
        : question === 'contact'
          ? 'contact'
          : 'identity',
      keepAttempt,
    );
  };
  const completionScreen = (): Screen => {
    if (!validStay) return 'dates';
    if (preferenceIssue === 'purpose' || preferenceIssue === 'purposeDetail') return 'purpose';
    if (preferenceIssue === 'roomType') return 'room';
    if (preferenceIssue === 'otaSource') return 'channel';
    return 'group';
  };
  /** After a person is saved or dropped, the guest is asked about companions before the final step. */
  const afterPersonScreen = (): Screen => {
    const next = completionScreen();
    return next === 'group' ? 'companions' : next;
  };
  /** Leaving a person's first screen: a new companion from the companions step goes back to its way of entry. */
  const beforePersonScreen = (): Screen =>
    editing === -1 || (editingTarget === 'new' && !returnToMembers)
      ? 'method'
      : returnToMembers
        ? completionScreen()
        : afterPersonScreen();
  const cancelPerson = () => {
    pendingDrafts.current.delete(personDraftKey(editingTarget));
    pendingQuestions.current.delete(personDraftKey(editingTarget));
    pendingScans.current.delete(personDraftKey(editingTarget));
    setDraft(editing === -1 ? representative : (members[editing] ?? emptyPersonDraft()));
    setScanned(false);
    go(returnToMembers ? completionScreen() : afterPersonScreen());
    if (returnToMembers) setTab('members');
    setReturnToMembers(false);
  };
  // Each scene demonstrates this screen's task; the scan guide already owns its full illustration.
  const illustration =
    screen === 'dates' || screen === 'purpose' || screen === 'room' || screen === 'channel'
      ? screen
      : screen === 'method'
        ? 'introduction'
        : screen === 'identity' || screen === 'contact'
          ? scanned
            ? null
            : screen
          : screen === 'group' || screen === 'companions'
            ? 'party'
            : null;
  const paymentScene = paymentMode ? groupPaymentScenes[paymentMode] : 'group';
  const titles: Record<Screen, string> = {
    welcome: 'Check-in nhẹ nhàng hơn',
    dates: 'Thời gian lưu trú',
    purpose: 'Mục đích lưu trú',
    room: 'Chọn hạng phòng',
    channel: 'Bạn đặt phòng qua đâu?',
    method: editing === -1 ? 'Làm quen với bạn nhé' : 'Thêm một người bạn đồng hành',
    scan: 'Quét căn cước của bạn',
    identity: scanned
      ? 'Đã đọc được! Bạn xem lại nhé'
      : editing === -1
        ? 'Thông tin của bạn'
        : 'Thông tin người đi cùng',
    contact: 'Thêm một chút nữa thôi',
    companions: 'Bạn đi cùng ai không?',
    group: 'Sẵn sàng nhận mã QR',
    payment: 'Đoàn của bạn thanh toán thế nào?',
  };
  const showPersonQuestion = (next: PersonQuestion, keepAttempt = false) => {
    setPersonQuestion(next);
    go(next === 'contact' ? 'contact' : 'identity', keepAttempt);
  };
  /** Opens the screen, person and question of a field a refused submit is about to focus. */
  const revealField = (field: string) => {
    if (field === 'terms') return go('welcome', true);
    if (field === 'stay') return go('dates', true);
    if (field === 'purpose' || field === 'purposeDetail') return go('purpose', true);
    if (field === 'roomType') return go('room', true);
    if (field === 'paymentMode') return go('payment', true);
    const dot = field.lastIndexOf('.');
    const key = field.slice('people.'.length, dot);
    const sub = field.slice(dot + 1) as PersonDraftField;
    if (!(editingPerson && key === editingKey)) {
      const index =
        key === 'representative'
          ? -1
          : key === 'new'
            ? members.length
            : party.members.findIndex((member) => personDraftKey({ memberId: member.id }) === key);
      editPerson(index, true);
    }
    // A scanned review shows every answer on one screen; its cells open their own editor.
    if (scanned && editingPerson && key === editingKey) return;
    const question = questionOf(sub);
    if (question === 'contact') setOptionalField(sub as OptionalPersonField);
    showPersonQuestion(question, true);
  };
  const nextPerson = (scanNext = false, person = draft) => {
    if (!today) return;
    const sequence = personQuestions(person);
    const next = sequence[sequence.indexOf(personQuestion) + 1];
    const advancing = !scanned && personQuestion !== 'contact' && next;
    // Each question checks its own fields; saving the person checks all of them. Skipping contact clears those.
    const fields = advancing
      ? questionFields(personQuestion, optionalField)
      : personFields.filter((field) => person === draft || !contactFields.includes(field));
    form.submit(() => (advancing ? showPersonQuestion(next) : savePerson(scanNext, person)), {
      only: fields.map(personField),
    });
  };
  const savePerson = (scanNext: boolean, person: PersonDraft) => {
    if (!today) return;
    const result = savePartyPerson(party, editingTarget, person, today);
    if (!result.ok) {
      if (result.reason === 'invalid') {
        const field = personFields.find((candidate) => result.issues[candidate]);
        if (field) afterPaint(() => form.focus(personField(field)));
        return;
      }
      // The duplicate document shows on its field and takes focus; limit and change failures stay toasts.
      if (result.reason === 'duplicate' && !scanned) showPersonQuestion('document', true);
      setPartyFailure(result);
      return;
    }
    pendingDrafts.current.delete(personDraftKey(editingTarget));
    pendingQuestions.current.delete(personDraftKey(editingTarget));
    pendingScans.current.delete(personDraftKey(editingTarget));
    setParty(result.party);
    if (scanNext && result.party.members.length < 50) {
      setEditing(result.party.members.length);
      setEditingTarget('new');
      setDraft(pendingDrafts.current.get('new') ?? emptyPersonDraft());
      setPersonQuestion('name');
      setScanned(false);
      go('scan');
    } else {
      go(returnToMembers ? completionScreen() : afterPersonScreen());
      if (returnToMembers) setTab('members');
      setReturnToMembers(false);
    }
  };
  /** Opens the add-a-companion flow from the companions step; an unfinished draft resumes where it stopped. */
  const addCompanion = () => {
    if (!canStart) {
      go('welcome');
      return;
    }
    setReturnToMembers(false);
    editPerson(members.length);
    if (!pendingDrafts.current.has('new')) go('method');
  };
  const submit = () => {
    if (!canStart) {
      go('welcome');
      return;
    }
    if (submitting.current || !today) return;
    // Trip answers come first: a refused submit opens the first of them to fix, or the booking channel.
    form.submit(submitParty, { only: declarationTripFieldOrder });
  };
  const submitParty = () => {
    if (otaSource === '') return go('channel');
    // Never silently submit the previous saved snapshot while meaningful edits remain unfinished.
    for (const [key, pending] of pendingDrafts.current) {
      const baseline = baselineDraft(key);
      if (!baseline || samePersonDraft(pending, baseline)) {
        pendingDrafts.current.delete(key);
        continue;
      }
      const index =
        key === 'representative'
          ? -1
          : key === 'new'
            ? members.length
            : party.members.findIndex((member) => personDraftKey({ memberId: member.id }) === key);
      editPerson(index);
      setPendingNotice(true);
      return;
    }
    // Then the representative, then each companion: the first problem opens that person's question.
    if (screen === 'group' && asksPayment) {
      form.submit(() => go('payment'), { only: declarationFields });
      return;
    }
    form.submit(() => {
      if (!stay || !purpose) return;
      submitting.current = true;
      create.mutate({
        checkInDate: stay.start,
        checkOutDate: stay.end,
        purpose,
        ...(purpose === 'other' ? { purposeDetail: purposeDetail.trim() } : {}),
        otaSource,
        ...(roomType ? { preferredRoomTypeId: roomType } : {}),
        ...(asksPayment && paymentMode ? { paymentMode } : {}),
        representative,
        members,
      });
    });
  };
  const back = () => {
    rememberDraft();
    if (screen === 'dates') go('welcome');
    else if (screen === 'purpose') go('dates');
    else if (screen === 'room') go('purpose');
    else if (screen === 'channel') go('room');
    else if (screen === 'method')
      go(
        editing === -1 && !representative.fullName
          ? 'channel'
          : returnToMembers
            ? completionScreen()
            : afterPersonScreen(),
      );
    else if (screen === 'identity' || screen === 'contact') {
      const sequence = personQuestions(draft);
      const previous = scanned
        ? null
        : screen === 'contact'
          ? 'address'
          : sequence[sequence.indexOf(personQuestion) - 1];
      if (previous) showPersonQuestion(previous);
      else if (returnToMembers && editingTarget !== 'new') {
        // The draft was remembered above; leaving an existing-person editor returns to its roster.
        go(completionScreen());
        setTab('members');
        setReturnToMembers(false);
      } else go(scanned ? 'scan' : beforePersonScreen());
    } else if (screen === 'scan') go(beforePersonScreen());
    else if (screen === 'companions') go('channel');
    else if (screen === 'group') go('companions');
    else if (screen === 'payment') go('group');
  };
  const switchTab = (next: 'checkin' | 'members') => {
    rememberDraft();
    setTab(next);
  };
  const primaryAction =
    screen === 'welcome'
      ? {
          label: 'Bắt đầu',
          disabled: !options.data,
          press: () =>
            form.submit(
              () => {
                onStartTerms();
                go('dates');
              },
              { only: ['terms'] },
            ),
        }
      : screen === 'dates'
        ? {
            label: 'Tiếp tục',
            press: () => form.submit(() => go('purpose'), { only: ['stay'] }),
          }
        : screen === 'purpose'
          ? {
              label: 'Tiếp tục',
              press: () => form.submit(() => go('room'), { only: ['purpose', 'purposeDetail'] }),
            }
          : screen === 'room'
            ? {
                label: 'Tiếp tục',
                press: () => form.submit(() => go('channel'), { only: ['roomType'] }),
              }
            : screen === 'channel'
              ? {
                  label: 'Tiếp tục',
                  press: () =>
                    form.submit(
                      () => {
                        if (otaSource === '') setOtaSource(null);
                        if (representative.fullName) go('companions');
                        else editPerson(-1);
                      },
                      { only: ['purpose', 'purposeDetail', 'roomType'] },
                    ),
                }
              : screen === 'method'
                ? { label: 'Quét CCCD / căn cước', press: () => go('scan') }
                : screen === 'companions'
                  ? {
                      label: pendingDrafts.current.has('new') ? 'Tiếp tục nhập' : 'Thêm người đi cùng',
                      press: addCompanion,
                      disabled: members.length >= 50,
                    }
                  : screen === 'identity' || screen === 'contact'
                    ? {
                        label:
                          scanned || personQuestion === 'address' || personQuestion === 'contact'
                            ? 'Lưu thông tin'
                            : 'Tiếp tục',
                        press: () => nextPerson(),
                      }
                    : screen === 'group' || screen === 'payment'
                      ? {
                          label: create.isPending
                            ? 'Đang gửi…'
                            : screen === 'payment'
                              ? 'Tạo mã QR'
                              : asksPayment
                                ? 'Tiếp tục'
                                : 'Hoàn tất và tạo QR',
                          press: submit,
                          disabled: create.isPending,
                        }
                      : null;
  const duplicatePerson = duplicateScan
    ? duplicateScan.target === 'representative'
      ? party.representative
      : party.members.find(
          (member) => typeof duplicateScan.target === 'object' && member.id === duplicateScan.target.memberId,
        )?.person
    : null;
  const duplicateNameWords = duplicatePerson?.fullName.trim().split(/\s+/u) ?? [];
  const duplicateInitials = [
    duplicateNameWords[0],
    duplicateNameWords.length > 1 ? duplicateNameWords.at(-1) : undefined,
  ]
    .map((word) => (word ? Array.from(word)[0] : ''))
    .join('')
    .toLocaleUpperCase();
  return (
    <FormScope form={form}>
      <YStack flex={1} minHeight={0} className="checkin-onboarding">
        <YStack
          id="declaration-panel-checkin"
          role="tabpanel"
          aria-labelledby="declaration-tab-checkin"
          display={tab === 'checkin' ? 'flex' : 'none'}
          flex={1}
          minHeight={0}
          paddingHorizontal="$lg"
          paddingTop="$sm"
          gap="$sm"
        >
          <style>{`.checkin-panel{animation:stayflow-checkin-enter .2s ease-out}.duplicate-scan-guide *{animation-play-state:paused!important}@keyframes stayflow-checkin-enter{from{opacity:0;transform:translateY(6px)}to{opacity:1;transform:translateY(0)}}@media(prefers-reduced-motion:reduce){.checkin-panel{animation:none}.checkin-onboarding button{transition:none!important}}`}</style>
          <YStack gap="$xs" flexShrink={0}>
            {screen !== 'welcome' && (
              <XStack
                role="progressbar"
                aria-label={t('Tiến độ khai báo')}
                aria-valuemin={0}
                aria-valuemax={progressSteps}
                aria-valuenow={currentStep}
                gap="$xs"
              >
                {Array.from({ length: progressSteps }, (_, index) => index + 1).map((step) => (
                  <YStack
                    key={step}
                    flex={1}
                    height={4}
                    borderRadius="$radius.pill"
                    backgroundColor={step <= currentStep ? '$primary' : '$subtle'}
                  />
                ))}
              </XStack>
            )}
            <XStack alignItems="center" gap="$sm">
              {screen !== 'welcome' && (
                <Button
                  intent="ghost"
                  icon={ArrowLeft}
                  iconOnly
                  aria-label={t('Quay lại')}
                  disabled={create.isPending}
                  onPress={back}
                />
              )}
              {illustration === 'dates' && (
                <YStack
                  width={56}
                  flexShrink={0}
                  data-checkin-illustration={illustration}
                  data-checkin-step={currentStep}
                >
                  <CheckinStepIllustration scene={illustration} layout="inline" />
                </YStack>
              )}
              <YStack flex={1} minWidth={0}>
                <div ref={heading} tabIndex={-1} style={{ outline: 'none' }}>
                  <Text role="heading" aria-level={1} variant="hero">
                    {t(titles[screen])}
                    {screen === 'dates' && (
                      <Text aria-hidden={true} color="$desktopDestructiveAction">
                        {' '}
                        *
                      </Text>
                    )}
                  </Text>
                </div>
              </YStack>
            </XStack>
          </YStack>
          <YStack flex={1} minHeight={0}>
            <YStack key={`${screen}:${personQuestion}`} flex={1} minHeight={0} gap="$sm" className="checkin-panel">
              {illustration && illustration !== 'dates' && (
                <YStack
                  flex={1}
                  minHeight={0}
                  maxHeight={174}
                  data-checkin-illustration={illustration}
                  data-checkin-step={currentStep}
                >
                  <CheckinStepIllustration scene={illustration} layout="fit" />
                </YStack>
              )}
              {screen === 'payment' && (
                <>
                  <Text muted>{t('Lễ tân sẽ xác nhận lại với bạn khi nhận phòng.')}</Text>
                  <YStack
                    flex={1}
                    minHeight={0}
                    maxHeight={174}
                    data-checkin-illustration={`payment-${paymentScene}`}
                    data-checkin-step={currentStep}
                  >
                    <GroupPaymentIllustration scene={paymentScene} />
                  </YStack>
                </>
              )}
              <YStack
                flex={screen === 'dates' || screen === 'scan' ? 1 : undefined}
                minHeight={0}
                flexShrink={screen === 'payment' ? 1 : 0}
                gap="$sm"
              >
                {screen === 'welcome' && <CheckinJourneyIllustration compact />}
                {pendingNotice && (
                  <ToastNotice eventKey={pendingNotice}>
                    {t('Bạn còn thông tin chưa lưu. Lưu hoặc hủy chỉnh sửa người này trước khi tạo QR.')}
                  </ToastNotice>
                )}
                {partyFailure && partyFailure.reason !== 'duplicate' && (
                  <ToastNotice eventKey={partyFailure}>
                    {partyFailure.reason === 'limit'
                      ? t('Đã đạt giới hạn 50 người đi cùng.')
                      : t('Người này đã thay đổi trong danh sách. Vui lòng chọn lại.')}
                  </ToastNotice>
                )}
                {screen === 'welcome' && (
                  <>
                    <Text variant="subtitle" muted>
                      {t('Chuẩn bị thông tin trước, để lúc đến khách sạn bạn chỉ cần nghỉ ngơi.')}
                    </Text>
                    <Text variant="caption" muted>
                      {t('Đây là khai báo trước, chưa phải đặt phòng hay xác nhận nhận phòng.')}
                    </Text>
                    {options.isPending && <Spinner aria-label={t('Đang tải thông tin khách sạn')} />}
                    {options.isError && (
                      <>
                        <LoadFailedState
                          message={t('Chưa tải được thông tin khách sạn.')}
                          onRetry={() => void options.refetch()}
                        />
                      </>
                    )}
                  </>
                )}
                {screen === 'dates' && (
                  <YStack ref={stayField as never} flex={1} minHeight={0}>
                    <DateRangePicker
                      id="declaration-stay"
                      invalid={Boolean(form.error('stay'))}
                      label={t('Thời gian lưu trú')}
                      placeholder={t('Chọn ngày nhận và trả phòng')}
                      value={stay}
                      onValueChange={setStay}
                      selectionLabels={{ start: t('Nhận phòng'), end: t('Trả phòng'), reset: t('Chọn lại') }}
                      guidedSelection={{
                        compact: true,
                        startPrompt: t('Chọn ngày nhận phòng'),
                        endPrompt: t('Chọn ngày trả phòng'),
                        completePrompt: t('Thời gian lưu trú'),
                      }}
                      onSelectionPendingChange={setSelectingStay}
                      onClear={() => setStay(null)}
                      min={today}
                      maxStart={options.data?.maxCheckInDate}
                      allowSameDay={false}
                    />
                    {form.error('stay') && (
                      <Text variant="caption" color="$desktopDestructiveAction" role="status">
                        {form.error('stay')}
                      </Text>
                    )}
                  </YStack>
                )}
                {screen === 'purpose' && (
                  <>
                    <DeclarationField
                      id="declaration-purpose"
                      name="purpose"
                      label={t('Mục đích lưu trú')}
                      required
                      error={form.error('purpose')}
                    >
                      <SelectPopover
                        id="declaration-purpose"
                        required
                        accessibilityLabel={t('Mục đích lưu trú')}
                        value={purpose}
                        placeholder={t('Chọn mục đích lưu trú')}
                        size="comfortable"
                        invalid={Boolean(form.error('purpose'))}
                        describedBy={form.error('purpose') ? 'declaration-purpose-error' : undefined}
                        options={currentStayPurposes.map((value) => ({ value, label: t(purposeLabels[value]) }))}
                        onValueChange={(value) => setPurpose(value as StayPurpose)}
                        searchable={false}
                      />
                    </DeclarationField>
                    {purpose === 'other' && (
                      <DeclarationField
                        id="declaration-purpose-detail"
                        name="purposeDetail"
                        label={t('Lý do lưu trú chi tiết')}
                        required
                        error={form.error('purposeDetail')}
                      >
                        <Input
                          id="declaration-purpose-detail"
                          aria-required
                          value={purposeDetail}
                          onChangeText={setPurposeDetail}
                          maxLength={500}
                          disabled={create.isPending}
                          aria-invalid={Boolean(form.error('purposeDetail'))}
                          aria-describedby={
                            form.error('purposeDetail') ? 'declaration-purpose-detail-error' : undefined
                          }
                          {...(form.error('purposeDetail')
                            ? {
                                borderColor: '$desktopDestructiveAction' as const,
                                focusStyle: { borderColor: '$desktopDestructiveAction' as const },
                              }
                            : {})}
                        />
                      </DeclarationField>
                    )}
                  </>
                )}
                {screen === 'room' && (
                  <>
                    {stay && (
                      <FieldGroup name="roomType" label={t('Chọn hạng phòng')}>
                        <RoomPreferencePicker
                          client={client}
                          accommodationId={accommodationId}
                          checkInDate={stay.start}
                          checkOutDate={stay.end}
                          value={roomType}
                          onChange={setRoomType}
                        />
                      </FieldGroup>
                    )}
                  </>
                )}
                {screen === 'channel' && (
                  <>
                    <DeclarationField id="declaration-ota-source" label={t('Bạn đặt phòng qua đâu?')} error={null}>
                      <SelectPopover
                        id="declaration-ota-source"
                        accessibilityLabel={t('Bạn đặt phòng qua đâu?')}
                        value={otaSource ?? ''}
                        placeholder={t('Chọn kênh đặt phòng')}
                        size="comfortable"
                        invalid={false}
                        describedBy={undefined}
                        options={otaSourceSchema.options.map((value) => ({ value, label: t(otaSourceLabels[value]) }))}
                        onValueChange={(value) => setOtaSource(value as OtaSource)}
                        searchable={false}
                      />
                    </DeclarationField>
                    {otaSource === null && (
                      <Text variant="caption" muted>
                        {t('Bạn đã bỏ qua kênh đặt phòng.')}
                      </Text>
                    )}
                  </>
                )}
                {screen === 'method' && (
                  <Text muted>{t('Quét QR trên CCCD/căn cước để điền nhanh. Bạn luôn có thể xem và sửa lại.')}</Text>
                )}
                {screen === 'scan' && !duplicateScan && (
                  <CitizenScan
                    onManual={() => {
                      setScanned(false);
                      showPersonQuestion('name');
                    }}
                    onRead={(person) => {
                      const incoming = applyScannedPerson(draft, person);
                      const duplicate = findPartyDuplicate(party, editingTarget, incoming);
                      if (duplicate) {
                        // Reject scanner data before it becomes an editor or pending draft.
                        if (editingTarget === 'new') {
                          const pending = pendingDrafts.current.get('new');
                          if (pending && findPartyDuplicate(party, 'new', pending)) {
                            pendingDrafts.current.delete('new');
                            pendingQuestions.current.delete('new');
                            pendingScans.current.delete('new');
                          }
                          if (findPartyDuplicate(party, 'new', draft)) setDraft(emptyPersonDraft());
                        }
                        setDuplicateScan(duplicate);
                        setViewDuplicate(false);
                        return;
                      }
                      setDraft(incoming);
                      setScanned(true);
                      showPersonQuestion('name');
                    }}
                  />
                )}
                {screen === 'scan' && duplicateScan && (
                  <YStack gap="$sm" className="duplicate-scan-guide" aria-hidden>
                    <YStack height={174} minHeight={0}>
                      <CheckinStepIllustration scene="scan" layout="fit" />
                    </YStack>
                    <Text variant="caption" muted textAlign="center">
                      {t('Đưa mặt có mã QR vào khung')}
                    </Text>
                  </YStack>
                )}
                {(screen === 'identity' || screen === 'contact') && today && (
                  <>
                    {personQuestion === 'contact' && (
                      <SelectPopover
                        accessibilityLabel={t('Thông tin liên hệ')}
                        value={optionalField}
                        size="comfortable"
                        options={[
                          { value: 'phone', label: t('Số điện thoại (không bắt buộc)') },
                          { value: 'email', label: t('Email (không bắt buộc)') },
                          ...(role === 'MEMBER'
                            ? [{ value: 'relation', label: t('Quan hệ với người đại diện (không bắt buộc)') }]
                            : []),
                        ]}
                        onValueChange={(value) => {
                          setOptionalField(value as OptionalPersonField);
                          form.reset();
                        }}
                      />
                    )}
                    {scanned ? (
                      <ScannedPersonReview
                        idPrefix={editing === -1 ? 'representative' : `member-${editing}`}
                        value={draft}
                        onChange={changeDraft}
                        error={personError}
                        name={personField}
                        today={today}
                        onOpenDuplicate={() => {
                          if (partyFailure?.reason !== 'duplicate') return;
                          const target = partyFailure.target;
                          if (target === 'representative') editPerson(-1);
                          else {
                            const index = party.members.findIndex((member) => member.id === target.memberId);
                            if (index >= 0) editPerson(index);
                          }
                        }}
                        documentError={duplicateMessage}
                      />
                    ) : (
                      <PersonForm
                        idPrefix={editing === -1 ? 'representative' : `member-${editing}`}
                        role={role}
                        value={draft}
                        onChange={changeDraft}
                        error={personError}
                        name={personField}
                        documentAction={
                          partyFailure?.reason === 'duplicate' ? (
                            <Button
                              intent="link"
                              onPress={() => {
                                const target = partyFailure.target;
                                if (target === 'representative') editPerson(-1);
                                else {
                                  const index = party.members.findIndex((member) => member.id === target.memberId);
                                  if (index >= 0) editPerson(index);
                                  else go('group');
                                }
                              }}
                            >
                              {t('Mở người đã có')}
                            </Button>
                          ) : undefined
                        }
                        today={today}
                        question={personQuestion}
                        optionalField={optionalField}
                      />
                    )}

                    {(editing !== -1 || representative.fullName) && (
                      <XStack gap="$sm">
                        <Button
                          intent="link"
                          flex={1}
                          {...(scanned ? { height: 24, minHeight: 24 } : {})}
                          onPress={cancelPerson}
                        >
                          {t('Hủy chỉnh sửa')}
                        </Button>
                        {(scanned || personQuestion === 'document') && (
                          <Button
                            intent="link"
                            flex={1}
                            {...(scanned ? { height: 24, minHeight: 24 } : {})}
                            onPress={() => go('scan')}
                          >
                            {t('Quét lại giấy tờ')}
                          </Button>
                        )}
                      </XStack>
                    )}
                    {!scanned && personQuestion === 'address' && (
                      <Button intent="link" onPress={() => showPersonQuestion('contact')}>
                        {t('Thêm thông tin liên hệ')}
                      </Button>
                    )}
                  </>
                )}
                {screen === 'companions' && (
                  <>
                    <Text muted>
                      {t('Thêm họ tại đây để lễ tân nhận phòng cho cả nhóm. Đi một mình thì bỏ qua bước này.')}
                    </Text>
                    {members.length > 0 && (
                      <YStack gap="$xs" flexShrink={1} minHeight={0}>
                        <Text variant="caption" muted>
                          {t(members.length === 1 ? 'Đã thêm 1 người' : 'Đã thêm {0} người', members.length)}
                        </Text>
                        <YStack
                          flexShrink={1}
                          minHeight={0}
                          maxHeight={120}
                          gap="$xs"
                          style={{ overflowY: 'auto', overscrollBehavior: 'contain' }}
                        >
                          {members.map((member, index) => (
                            <Text key={party.members[index]!.id} fontWeight="600" numberOfLines={1}>
                              {member.fullName}
                            </Text>
                          ))}
                        </YStack>
                      </YStack>
                    )}
                  </>
                )}
                {screen === 'group' && (
                  <>
                    <Card>
                      <Card.Content>
                        <YStack gap="$sm">
                          <Text fontWeight="600">
                            {t(members.length ? '{0} thành viên đã lưu' : '1 thành viên đã lưu', members.length + 1)}
                          </Text>
                          <YStack gap="$xs">
                            <Text variant="caption" muted>
                              {t('Người đại diện')}
                            </Text>
                            <Text fontWeight="600">{representative.fullName}</Text>
                          </YStack>
                          {stay && (
                            <XStack gap="$sm">
                              {(
                                [
                                  [t('Nhận phòng'), stay.start],
                                  [t('Trả phòng'), stay.end],
                                ] as const
                              ).map(([label, date]) => (
                                <YStack key={label} flex={1} minWidth={0} gap="$xs">
                                  <Text variant="caption" muted>
                                    {label}
                                  </Text>
                                  <Text fontWeight="600">{formatBusinessDate(date, intlLocale(locale))}</Text>
                                </YStack>
                              ))}
                            </XStack>
                          )}
                          <Button intent="ghost" onPress={() => switchTab('members')}>
                            {t('Xem thành viên')}
                          </Button>
                        </YStack>
                      </Card.Content>
                    </Card>
                    <Text variant="caption" muted>
                      {t('Thông tin chỉ gửi khi bạn hoàn tất. Sau đó, lễ tân hỗ trợ chỉnh sửa nếu cần.')}
                    </Text>
                  </>
                )}
                {screen === 'payment' && (
                  <FieldGroup name="paymentMode" label={t('Cách thanh toán của đoàn')} flexShrink={1} minHeight={0}>
                    {/* A short phone gives up the art, then scrolls the ways; the error stays beside the button. */}
                    <YStack
                      flexShrink={1}
                      minHeight={0}
                      data-testid="payment-choices"
                      style={{ overflowY: 'auto', overscrollBehavior: 'contain' }}
                    >
                      <GroupPaymentPicker
                        label={t('Cách thanh toán của đoàn')}
                        options={groupPaymentModeOptions(message)}
                        value={paymentMode}
                        disabled={create.isPending}
                        onValueChange={setPaymentMode}
                      />
                    </YStack>
                  </FieldGroup>
                )}
                {(screen === 'group' || screen === 'payment') && create.isError && (
                  <ToastNotice
                    eventKey={create.error}
                    action={{
                      label: t('Kiểm tra chuyến đi'),
                      onPress: () => {
                        void options.refetch();
                        go('dates');
                      },
                    }}
                  >
                    {errorDetail
                      ? message(errorDetail)
                      : t('Chưa tạo được bản khai báo. Vui lòng kiểm tra kết nối và thử lại.')}{' '}
                    {t('Thông tin vẫn còn ở đây. Bạn có thể sửa hoặc thử gửi lại.')}
                  </ToastNotice>
                )}
              </YStack>
            </YStack>
          </YStack>
          {primaryAction && (
            <YStack flexShrink={0} paddingVertical="$sm" gap="$sm">
              {screen === 'welcome' && (
                <FieldGroup name="terms" label={t('Điều khoản sử dụng')}>
                  {welcomeTerms}
                </FieldGroup>
              )}
              <XStack gap="$sm" alignItems="center">
                {(screen === 'room' || screen === 'channel' || screen === 'contact') && (
                  <Button
                    intent="ghost"
                    disabled={create.isPending}
                    onPress={() => {
                      if (screen === 'room') {
                        setRoomType('');
                        go('channel');
                      } else if (screen === 'contact') {
                        const clean = { ...draft, phone: '', email: '', relation: '' };
                        setDraft(clean);
                        nextPerson(false, clean);
                      } else {
                        setOtaSource(null);
                        if (representative.fullName) go('companions');
                        else editPerson(-1);
                      }
                    }}
                  >
                    {t('Bỏ qua')}
                  </Button>
                )}
                <Button
                  flex={1}
                  disabled={create.isPending || ('disabled' in primaryAction && primaryAction.disabled)}
                  onPress={primaryAction.press}
                >
                  {t(primaryAction.label)}
                </Button>
              </XStack>
              {screen === 'method' && (
                <Button intent="outline" onPress={() => showPersonQuestion('name')}>
                  {t('Nhập tay / dùng hộ chiếu')}
                </Button>
              )}
              {screen === 'companions' && (
                <Button intent="outline" disabled={create.isPending} onPress={() => go('group')}>
                  {t(members.length ? 'Tiếp tục' : 'Tôi đi một mình')}
                </Button>
              )}
            </YStack>
          )}
        </YStack>
        <YStack
          id="declaration-panel-members"
          role="tabpanel"
          aria-labelledby="declaration-tab-members"
          flex={1}
          minHeight={0}
          display={tab === 'members' ? 'flex' : 'none'}
        >
          <YStack flex={1} minHeight={0} padding="$lg">
            <DraftMembersPanel
              party={party}
              enabled={Boolean(today) && canStart && !create.isPending}
              pending={[...pendingDrafts.current].map(([key, person]) => ({
                target: key === 'representative' || key === 'new' ? key : { memberId: key.slice('member:'.length) },
                person,
              }))}
              onEdit={(index) => {
                setReturnToMembers(true);
                editPerson(index);
              }}
              onRemove={(memberId) => {
                pendingDrafts.current.delete(personDraftKey({ memberId }));
                pendingQuestions.current.delete(personDraftKey({ memberId }));
                setParty((current) => removePartyMember(current, memberId));
                if (typeof editingTarget === 'object' && editingTarget.memberId === memberId) {
                  setDraft(emptyPersonDraft());
                  go(completionScreen());
                  setTab('members');
                  setReturnToMembers(false);
                } else if (screen === 'payment' && members.length === 1) {
                  // A guest alone is not a group: there is nothing left to ask on this screen.
                  go('group');
                  setTab('members');
                }
              }}
              onAdd={() => {
                setReturnToMembers(true);
                editPerson(members.length);
              }}
              onScan={() => {
                if (!canStart) {
                  go('welcome');
                  return;
                }
                setReturnToMembers(true);
                editPerson(members.length);
                go('scan');
              }}
              onContinue={() => switchTab('checkin')}
            />
          </YStack>
        </YStack>
        {duplicateScan &&
          duplicatePerson &&
          (viewDuplicate ? (
            <DraftMemberDetails
              person={duplicatePerson}
              representative={duplicateScan.target === 'representative'}
              onClose={() => setViewDuplicate(false)}
              onEdit={() => {
                const target = duplicateScan.target;
                const index =
                  target === 'representative' ? -1 : party.members.findIndex((member) => member.id === target.memberId);
                if (target === 'representative' || index >= 0) editPerson(index);
              }}
            />
          ) : (
            <ContentDialog
              title={t('Thành viên đã có')}
              closeLabel={t('Đóng')}
              closePlacement="header"
              onClose={() => go('scan')}
            >
              <XStack alignItems="flex-start" gap="$sm">
                <YStack
                  width={36}
                  height={36}
                  flexShrink={0}
                  alignItems="center"
                  justifyContent="center"
                  borderRadius="$radius.circle"
                  backgroundColor="$subtle"
                  aria-hidden
                >
                  <Text fontSize={12} fontWeight="700" color="$actionTextThemed">
                    {duplicateInitials}
                  </Text>
                </YStack>
                <YStack flex={1} minWidth={0} gap="$xs">
                  <Text fontSize={16} lineHeight={22} fontWeight="600" style={{ overflowWrap: 'anywhere' }}>
                    {duplicatePerson.fullName}
                  </Text>
                  <Text variant="caption" muted>
                    {t('Đã được thêm trước đó.')}
                  </Text>
                </YStack>
              </XStack>
              <Button onPress={() => go('scan')}>{t('Quét người khác')}</Button>
              <Button intent="ghost" onPress={() => setViewDuplicate(true)}>
                {t('Xem thành viên')}
              </Button>
            </ContentDialog>
          ))}
        <MobileTabBar
          label={t('Điều hướng khai báo')}
          value={tab}
          onValueChange={switchTab}
          options={[
            {
              value: 'checkin',
              label: t('Check-in'),
              icon: Clipboard,
              id: 'declaration-tab-checkin',
              panelId: 'declaration-panel-checkin',
            },
            {
              value: 'members',
              label: t('Thành viên'),
              icon: Users,
              count: representative.fullName ? members.length + 1 : 0,
              id: 'declaration-tab-members',
              panelId: 'declaration-panel-members',
            },
          ]}
        />
      </YStack>
    </FormScope>
  );
}
