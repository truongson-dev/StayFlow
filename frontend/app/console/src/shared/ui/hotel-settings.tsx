import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from 'react';
import {
  Button,
  Check,
  FieldErrorText,
  FieldLabel,
  HelpCircle,
  Text,
  Tooltip,
  ToastNotice,
  useFormFieldError,
  useFormFieldFocus,
  type FieldControl,
  type FocusableControl,
} from '@di/ui';
import { useConsoleText } from '@/shared/i18n';
import styles from './hotel-settings.module.css';

export type HotelSettingsGroup = 'general' | 'operations' | 'stay' | 'finance';
export type HotelSettingsItem = { id: string; title: string; group: HotelSettingsGroup };

type SettingsEditor = HotelSettingsItem & { dirty: boolean; busy: boolean; close: () => void };
type SettingsDirectory = {
  items: readonly HotelSettingsItem[];
  search: string;
  setSearch: (search: string) => void;
  register: (item: HotelSettingsItem) => () => void;
  registerEditor: (id: string, read: () => SettingsEditor) => () => void;
  requestEdit: (id: string) => boolean;
  activeGroup: HotelSettingsGroup;
  activeSection: string;
  setActiveSection: (id: string) => void;
  selectionScrollRef: RefObject<boolean>;
  selection: { group: HotelSettingsGroup; sectionId?: string; revision: number };
  select: (group: HotelSettingsGroup, sectionId?: string) => void;
  scrollRef: RefObject<HTMLDivElement | null>;
};
const Directory = createContext<SettingsDirectory | null>(null);

/** Console-only directory: sections register after their data and permissions allow them to render. */
export function HotelSettingsProvider({ children }: { children: ReactNode }) {
  const { t } = useConsoleText();
  const [items, setItems] = useState<HotelSettingsItem[]>([]);
  const [search, setSearchValue] = useState('');
  const scrollRef = useRef<HTMLDivElement>(null);
  const selectionScrollRef = useRef(false);
  const editorsRef = useRef(new Map<string, () => SettingsEditor>());
  const noticeRevision = useRef(0);
  const [blockedEditor, setBlockedEditor] = useState<{
    id: string;
    title: string;
    busy: boolean;
    revision: number;
  } | null>(null);
  const [currentSection, setActiveSection] = useState('');
  const [selection, setSelection] = useState<{ group: HotelSettingsGroup; sectionId?: string; revision: number }>({
    group: 'general',
    revision: 0,
  });
  const registerEditor = useCallback((id: string, read: () => SettingsEditor) => {
    editorsRef.current.set(id, read);
    return () => {
      if (editorsRef.current.get(id) === read) editorsRef.current.delete(id);
      setBlockedEditor((current) => (current?.id === id ? null : current));
    };
  }, []);
  const leaveEditors = useCallback((shouldLeave: (editor: SettingsEditor) => boolean) => {
    const leaving = [...editorsRef.current.values()].map((read) => read()).filter(shouldLeave);
    const blocked = leaving.find((editor) => editor.dirty || editor.busy);
    if (blocked) {
      selectionScrollRef.current = true;
      setActiveSection(blocked.id);
      setSearchValue('');
      setSelection((current) => ({ group: blocked.group, sectionId: blocked.id, revision: current.revision + 1 }));
      setBlockedEditor({
        id: blocked.id,
        title: blocked.title,
        busy: blocked.busy,
        revision: ++noticeRevision.current,
      });
      return false;
    }
    for (const editor of leaving) editor.close();
    setBlockedEditor(null);
    return true;
  }, []);
  const setSearch = useCallback(
    (value: string) => {
      if (!leaveEditors((editor) => !matchesHotelSetting(editor.title, value))) return;
      selectionScrollRef.current = false;
      setSearchValue(value);
    },
    [leaveEditors],
  );
  const select = useCallback(
    (group: HotelSettingsGroup, sectionId?: string) => {
      if (!leaveEditors((editor) => editor.id !== sectionId)) return;
      selectionScrollRef.current = true;
      setActiveSection(sectionId ?? '');
      setSelection((current) => ({ group, sectionId, revision: current.revision + 1 }));
    },
    [leaveEditors],
  );
  const requestEdit = useCallback(
    (id: string) => {
      if (!leaveEditors((editor) => editor.id !== id)) return false;
      selectionScrollRef.current = true;
      setActiveSection(id);
      return true;
    },
    [leaveEditors],
  );
  const register = useCallback((item: HotelSettingsItem) => {
    setItems((current) => [...current.filter((entry) => entry.id !== item.id), item]);
    return () => setItems((current) => current.filter((entry) => entry.id !== item.id));
  }, []);
  const matching = items.filter((item) => matchesHotelSetting(item.title, search));
  const activeGroup = matching.some((item) => item.group === selection.group)
    ? selection.group
    : (matching[0]?.group ?? selection.group);
  const groupItems = matching.filter((item) => item.group === activeGroup);
  const activeSection = groupItems.some((item) => item.id === currentSection)
    ? currentSection
    : (groupItems[0]?.id ?? '');
  const value = useMemo(
    () => ({
      items,
      search,
      setSearch,
      register,
      registerEditor,
      requestEdit,
      activeGroup,
      activeSection,
      setActiveSection,
      selectionScrollRef,
      selection,
      select,
      scrollRef,
    }),
    [items, search, setSearch, register, registerEditor, requestEdit, activeGroup, activeSection, selection, select],
  );
  return (
    <Directory.Provider value={value}>
      {children}
      {blockedEditor && (
        <ToastNotice
          tone="warning"
          eventKey={blockedEditor.revision}
          action={{ label: t('Quay lại'), onPress: () => setBlockedEditor(null) }}
          onDismiss={() => setBlockedEditor(null)}
        >
          {t(
            blockedEditor.busy
              ? 'Vui lòng chờ thao tác ở “{0}” hoàn tất trước khi chuyển mục.'
              : 'Vui lòng lưu thay đổi ở “{0}” trước khi chuyển sang mục khác.',
            blockedEditor.title,
          )}
        </ToastNotice>
      )}
    </Directory.Provider>
  );
}

export function useHotelSettings() {
  const directory = useContext(Directory);
  if (!directory) throw new Error('Hotel settings directory is missing.');
  return directory;
}

/** Uses the same guard for opening another editor and for the Settings directory. */
export function useHotelSettingsEditGuard(): (id: string) => boolean {
  const directory = useContext(Directory);
  return directory?.requestEdit ?? (() => true);
}

const searchText = (value: string) =>
  value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[đĐ]/g, 'd')
    .toLowerCase()
    .trim();
export const matchesHotelSetting = (title: string, search: string) => searchText(title).includes(searchText(search));
export const hotelSettingsAnchor = (id: string) => `hotel-settings-${id}`;

/** The existing explanation is available on hover, keyboard focus, or a click on the question mark. */
function HotelSettingsHelp({ title, description }: { title: string; description: string }) {
  const { t } = useConsoleText();
  const id = useId();
  const [open, setOpen] = useState(false);
  return (
    <Tooltip open={open} onOpenChange={setOpen} placement="bottom-start" delay={{ open: 100, close: 150 }}>
      <Tooltip.Trigger asChild>
        <button
          type="button"
          className={styles.help}
          aria-label={t('Giải thích: {0}', title)}
          aria-describedby={open ? id : undefined}
          onClick={() => setOpen(true)}
          onKeyDown={(event) => {
            if (event.key === 'Escape') setOpen(false);
          }}
        >
          <HelpCircle size={15} color="$muted" />
        </button>
      </Tooltip.Trigger>
      <Tooltip.Content
        id={id}
        maxWidth={360}
        padding={14}
        borderRadius={10}
        borderWidth={1}
        borderColor="$desktopBorder"
        backgroundColor="$background"
        zIndex={1000}
      >
        <Text fontSize={13} lineHeight={20} color="$color">
          {description}
        </Text>
      </Tooltip.Content>
    </Tooltip>
  );
}

/** Presentation of one hotel setting; the caller continues to own the original form and save workflow. */
export function HotelSettingsSection({
  id,
  title,
  group,
  description,
  aside,
  actions,
  children,
  footer,
  editing = false,
  isDefault = false,
  isCustomized = false,
  dirty = false,
  busy = false,
  onCloseEdit,
}: HotelSettingsItem & {
  description?: string;
  aside?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
  editing?: boolean;
  isDefault?: boolean;
  isCustomized?: boolean;
  dirty?: boolean;
  busy?: boolean;
  onCloseEdit?: () => void;
}) {
  const { t } = useConsoleText();
  const directory = useContext(Directory);
  const register = directory?.register;
  useEffect(() => register?.({ id, title, group }), [register, id, title, group]);
  const editorRef = useRef<SettingsEditor>({ id, title, group, dirty, busy, close: () => onCloseEdit?.() });
  useLayoutEffect(() => {
    editorRef.current = { id, title, group, dirty, busy, close: () => onCloseEdit?.() };
  });
  const registerEditor = directory?.registerEditor;
  const canClose = onCloseEdit !== undefined;
  useLayoutEffect(() => {
    if (!editing || !canClose || !registerEditor) return;
    return registerEditor(id, () => editorRef.current);
  }, [editing, canClose, registerEditor, id]);
  return (
    <section
      id={hotelSettingsAnchor(id)}
      aria-labelledby={`${hotelSettingsAnchor(id)}-title`}
      className={styles.section}
      hidden={directory ? group !== directory.activeGroup || !matchesHotelSetting(title, directory.search) : undefined}
      data-hotel-setting={id}
      data-active={directory?.activeSection === id ? 'true' : undefined}
    >
      <header className={styles.header}>
        <div className={styles.titleRow}>
          <h2 id={`${hotelSettingsAnchor(id)}-title`} className={styles.title}>
            {title}
          </h2>
          {description && <HotelSettingsHelp title={title} description={description} />}
          {(isDefault || isCustomized) && (
            <span className={styles.policyBadge} data-source={isDefault ? 'default' : 'customized'}>
              {t(isDefault ? 'Mặc định' : 'Đã tùy chỉnh')}
            </span>
          )}
        </div>
        {actions && <div className={styles.actions}>{actions}</div>}
      </header>
      {aside && <div className={styles.status}>{aside}</div>}
      {editing ? (
        <div className={styles.editingCard}>
          <div className={styles.body}>{children}</div>
          {footer && <div className={styles.footer}>{footer}</div>}
        </div>
      ) : (
        <div className={styles.body}>{children}</div>
      )}
    </section>
  );
}

/** Read mode only. Editable controls remain the application's existing form components. */
export function HotelSettingsReadGroup({
  title,
  rows,
}: {
  title?: string;
  rows: readonly { label: string; value: ReactNode }[];
}) {
  return (
    <div className={styles.readGroup}>
      {title && <h3 className={styles.groupTitle}>{title}</h3>}
      <dl className={styles.values}>
        {rows.map((row) => (
          <div className={styles.valueRow} key={row.label}>
            <dt>{row.label}</dt>
            <dd>{row.value}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

/** One Console settings row, using the existing form error and focus registry. */
export function HotelSettingsField({
  label,
  name,
  hint,
  children,
}: {
  label: string;
  name?: string;
  hint?: string;
  children: (control: FieldControl) => ReactNode;
}) {
  const id = useId();
  const controlRef = useRef<FocusableControl | null>(null);
  const { error } = useFormFieldError(name, undefined);
  useFormFieldFocus(name, () => {
    const element = document.getElementById(id);
    element?.scrollIntoView({ block: 'nearest' });
    if (controlRef.current?.focus) controlRef.current.focus({ preventScroll: true });
    else element?.focus({ preventScroll: true });
  });
  const describedBy = [hint ? `${id}-hint` : null, error ? `${id}-error` : null].filter(Boolean).join(' ') || undefined;
  return (
    <div className={styles.editRow}>
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <div className={styles.editControl}>
        {children({
          id,
          describedBy,
          invalid: !!error,
          required: false,
          ref: (node) => {
            controlRef.current = node;
          },
        })}
        {error && <FieldErrorText id={`${id}-error`}>{error}</FieldErrorText>}
        {hint && (
          <Text id={`${id}-hint`} muted fontSize={12} lineHeight={18}>
            {hint}
          </Text>
        )}
      </div>
    </div>
  );
}

export function HotelSettingsFormGroup({ title, children }: { title?: string; children: ReactNode }) {
  return (
    <div className={styles.formGroup}>
      {title && <h3 className={styles.formGroupTitle}>{title}</h3>}
      {children}
    </div>
  );
}

export function HotelSettingsActions({
  cancelLabel,
  saveLabel,
  onCancel,
  onSave,
  busy = false,
  saveDisabled = false,
}: {
  cancelLabel: string;
  saveLabel: string;
  onCancel: () => void;
  onSave: () => void;
  busy?: boolean;
  saveDisabled?: boolean;
}) {
  return (
    <div className={styles.editorActions}>
      <Button intent="ghost" compactAction height={36} minHeight={36} disabled={busy} onPress={onCancel}>
        <Text fontSize={13} lineHeight={18} fontWeight="500" color="inherit">
          {cancelLabel}
        </Text>
      </Button>
      <Button
        compactAction
        height={36}
        minHeight={36}
        disabled={busy || saveDisabled}
        onPress={onSave}
        aria-busy={busy}
      >
        <Check size={16} color="$background" />
        <Text fontSize={13} lineHeight={18} fontWeight="500" color="inherit">
          {saveLabel}
        </Text>
      </Button>
    </div>
  );
}
