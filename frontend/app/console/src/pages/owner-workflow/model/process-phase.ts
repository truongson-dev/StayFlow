import type { Message } from '@repo/shared/i18n';
import { words, type ProcessMap, type ProcessMapNode } from '@repo/entities/process-map';
import { processStages, type ProcessStage } from './process-stages';

/**
 * What an owner calls a stretch of the process. BPMN carries no phase; it is read from each step's name, so the
 * overview shows a handful of named clusters instead of every step.
 */
export type ProcessPhaseKey =
  'intake' | 'verify' | 'dispatch' | 'room' | 'assign' | 'service' | 'payment' | 'approve' | 'handover' | 'finish';

/** Reading order of the phases, used to order alternatives that happen at the same point. */
const phaseLabels: Readonly<Record<ProcessPhaseKey, Message>> = {
  intake: { key: 'Tiếp nhận' },
  verify: { key: 'Xác minh' },
  dispatch: { key: 'Phân công' },
  room: { key: 'Kiểm tra phòng' },
  assign: { key: 'Gán phòng' },
  service: { key: 'Thực hiện' },
  payment: { key: 'Thanh toán' },
  approve: { key: 'Xác nhận' },
  handover: { key: 'Bàn giao' },
  finish: { key: 'Hoàn tất' },
};

/** The stage's name in process language. */
function processPhaseLabel(key: ProcessPhaseKey): Message {
  return phaseLabels[key];
}

const order: readonly ProcessPhaseKey[] = [
  'intake',
  'verify',
  'dispatch',
  'room',
  'assign',
  'service',
  'payment',
  'approve',
  'handover',
  'finish',
];
/** First match wins: the more specific action comes before the words a later phase also uses. */
const rules: readonly [ProcessPhaseKey, RegExp][] = [
  ['handover', words('bàn giao', 'giao chìa', 'chìa khóa', 'thẻ phòng', 'cấp mã')],
  ['payment', words('thanh toán', 'hóa đơn', 'chi phí', 'số dư', 'công nợ', 'thu tiền', 'hoàn tiền')],
  [
    'dispatch',
    words(
      'phân công',
      'chỉ định',
      'phân phối',
      'broadcast',
      'nhận việc',
      'nhắc nhở',
      'lọc nhân viên',
      'thông báo tới',
      'thông báo lên',
    ),
  ],
  ['assign', words('gán', 'xếp phòng', 'phân phòng')],
  ['service', words('dọn', 'vệ sinh', 'cấp đồ', 'phục vụ', 'thực hiện công việc')],
  ['room', words('kiểm tra phòng', 'trạng thái phòng', 'chọn phòng')],
  ['finish', words('hoàn tất', 'hoàn thành', 'đánh giá')],
  ['approve', words('xác nhận', 'approve', 'phê duyệt', 'duyệt')],
  ['verify', words('đối sánh', 'đối chiếu', 'xác minh', 'kiểm tra', 'sửa thông tin')],
  [
    'intake',
    words(
      'yêu cầu',
      'nhập',
      'khai báo',
      'đăng ký',
      'truy cập',
      'qr',
      'quét',
      'mã',
      'phân loại',
      'thêm người',
      'ghi âm',
      'khởi tạo',
      'check-in',
      'checkout',
      'trả phòng',
      'trả riêng',
      'nhận phòng',
    ),
  ],
];
/** A line longer than this folds the phases named after a single step into the phase before them. */
const MOST_PHASES = 7;
/** A cluster joins at most two phases and this many steps, so its name stays short and its branch fits a screen. */
const MOST_CLUSTER_STEPS = 5;
/** Phases that open what follows them: assigning a room before approving it, handing the key over before closing. */
const leansForward: ReadonlySet<ProcessPhaseKey> = new Set(['assign', 'handover']);
const isSystem = (node: Pick<ProcessMapNode, 'type'>) => /^(service|script|businessRule|send)Task$/.test(node.type);

export interface ProcessPhase {
  /** The phase's key, or its first step's id when the phase is named after that step. */
  id: string;
  key: ProcessPhaseKey | null;
  /** Reading-order number of the phase, 1 first. */
  number: number;
  /**
   * The name to translate, one part per phase it gathers ("Phân công", "Kiểm tra phòng"); a phase of no known kind is
   * named after its first step, cut to a few words, which passes through untranslated.
   */
  title: readonly Message[];
  steps: ProcessStage['steps'];
}

/** Who does a step, said again at the start of its name although the lane already says it. */
const actor = /^(?:lễ tân|khách hàng|khách lưu trú|khách|nhân viên buồng phòng|nhân viên|hệ thống)\s+/iu;
/** Words that only announce the action ("Tiến hành kiểm tra phòng", "Bấm Tạo mã"); kept before a bare noun. */
const filler = /^(?:thực hiện|tiến hành|bắt đầu|bấm)\s+/iu;
/** Two-syllable words a cut must not split, so a short name never ends on half a word ("hóa đơn điện | tử"). */
const compounds = new Set([
  'hệ thống',
  'dịch vụ',
  'điện tử',
  'điện thoại',
  'thông tin',
  'thông báo',
  'cá nhân',
  'nhiệm vụ',
  'hóa đơn',
  'trạng thái',
  'công nợ',
  'công việc',
  'chi phí',
  'phát sinh',
  'lưu trú',
  'lễ tân',
  'buồng phòng',
  'kiểm tra',
  'xác nhận',
  'nhân viên',
  'yêu cầu',
  'nội dung',
  'văn bản',
  'đặt phòng',
  'khách sạn',
  'truy cập',
  'định danh',
  'giấy tờ',
  'số dư',
  'còn lại',
]);
/**
 * A step's name cut to its first few words, before the place, the tool or the person it mentions, without the actor
 * or a filler verb in front ("Lễ tân trả riêng một phòng trên Extension" → "Trả riêng một phòng"). The full name stays
 * where the step itself is shown.
 */
export function shortStepName(name: string | null, most = 5): string {
  const text = (name ?? '')
    .normalize('NFC')
    .replace(/[“”"']/g, '')
    .trim();
  const head =
    text
      .split(
        /\s*[,:;(/–—]\s*|\s+-\s+|(?<![\p{L}\p{N}])(?:dành cho|thay cho|trên|cho|vào|với|và|hoặc|tại|để|tới|lên|thành|của)(?![\p{L}\p{N}])/u,
      )
      .map((part) => part.trim())
      .find(Boolean) ?? text;
  const bare = (
    [
      [actor, 2],
      [filler, 3],
    ] as const
  ).reduce((part, [pattern, least]) => {
    const rest = part.replace(pattern, '');
    return rest.split(/\s+/).length >= least ? rest : part;
  }, head);
  const all = bare.split(/\s+/);
  let kept = Math.min(most, all.length);
  while (kept > 1 && kept < all.length && compounds.has(`${all[kept - 1]} ${all[kept]}`.toLowerCase())) kept -= 1;
  const cut = all.slice(0, kept).join(' ');
  return cut.charAt(0).toLocaleUpperCase('vi') + cut.slice(1);
}

/**
 * The work steps as a few named clusters in reading order. Steps of one phase need not be next to each other: a step
 * joins the phase of its kind wherever that phase began. An automatic step that only hands work on joins the phase
 * before it, and a step of no known kind starts a phase named after it. A phase of a single step is too small to stand
 * alone: it joins the cluster before it, or else the phase after it (the phase after first for one that opens what
 * follows), while the two fit `MOST_CLUSTER_STEPS`. Every step
 * belongs to exactly one cluster.
 */
export function processPhases(map: Pick<ProcessMap, 'nodes'>): ProcessPhase[] {
  const phases: Omit<ProcessPhase, 'number'>[] = [];
  const rank = (key: ProcessPhaseKey | null | 'join') =>
    key === null || key === 'join' ? order.length : order.indexOf(key);
  for (const stage of processStages(map)) {
    const steps = stage.steps
      .map((step) => {
        const name = (step.node.name ?? '').normalize('NFC').toLowerCase();
        const key = rules.find(
          ([phase, pattern]) => (!isSystem(step.node) || phase === 'dispatch') && pattern.test(name),
        )?.[0];
        return { step, key: key ?? (isSystem(step.node) ? ('join' as const) : null) };
      })
      .sort((left, right) => rank(left.key) - rank(right.key));
    for (const { step, key } of steps) {
      const home =
        key === 'join' ? phases[phases.length - 1] : key ? phases.find((phase) => phase.key === key) : undefined;
      if (home) home.steps.push(step);
      else
        phases.push({
          id: key && key !== 'join' ? key : step.node.id,
          key: key === 'join' ? null : key,
          title: [key && key !== 'join' ? processPhaseLabel(key) : { key: shortStepName(step.node.name) }],
          steps: [step],
        });
    }
  }
  // Too many phases for one line: the ones named after a single step fold into the phase before them, last first.
  for (let index = phases.length - 1; index > 0 && phases.length > MOST_PHASES; index -= 1) {
    const phase = phases[index];
    const before = phases[index - 1];
    if (phase && before && phase.key === null) {
      before.steps.push(...phase.steps);
      phases.splice(index, 1);
    }
  }
  const clusters: Omit<ProcessPhase, 'number'>[] = [];
  const fits = (phase: Omit<ProcessPhase, 'number'>, other: Omit<ProcessPhase, 'number'> | undefined) =>
    !!other && other.title.length === 1 && phase.steps.length + other.steps.length <= MOST_CLUSTER_STEPS;
  for (let index = 0; index < phases.length; index += 1) {
    const phase = phases[index];
    if (!phase) continue;
    const before = clusters[clusters.length - 1];
    const after = phases[index + 1];
    const back = () => {
      if (!before) return;
      before.title = [...before.title, ...phase.title];
      before.steps.push(...phase.steps);
    };
    const ahead = () => {
      if (!after) return;
      clusters.push({ ...phase, title: [...phase.title, ...after.title], steps: [...phase.steps, ...after.steps] });
      index += 1;
    };
    const lone = phase.steps.length === 1;
    const forward = phase.key !== null && leansForward.has(phase.key);
    if (lone && forward && fits(phase, after)) ahead();
    else if (lone && fits(phase, before)) back();
    else if (lone && fits(phase, after)) ahead();
    else clusters.push(phase);
  }
  return clusters.map((phase, index) => ({ ...phase, number: index + 1 }));
}

/** A cluster's name: its first phase as written, the ones it gathers after it in lower case ("Phân công & kiểm tra phòng"). */
export function processPhaseName(
  phase: Pick<ProcessPhase, 'title'>,
  message: (value: Message) => string,
  locale?: string,
) {
  return phase.title
    .map((part, index) => (index ? message(part).toLocaleLowerCase(locale) : message(part)))
    .join(' & ');
}

/** The phase a step belongs to, so a step's work opens under its phase. */
export function processPhaseOf(phases: readonly ProcessPhase[], elementId: string): ProcessPhase | undefined {
  return phases.find((phase) => phase.steps.some((step) => step.node.id === elementId));
}
