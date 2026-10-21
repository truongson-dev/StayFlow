export {
  DesktopOverlay,
  DesktopOverlayClose,
  DesktopOverlayActions,
  useDraftChanges,
  DRAWER_WIDTHS,
  type DrawerSize,
} from './components/desktop-overlay.web';
export { desktopFontCSS } from './desktop-fonts';
export { restoreFocus } from './lib/focus-modality';

export { DesktopCombobox, type DesktopChoice, type DesktopComboboxAction } from './components/desktop-combobox.web';

export { SwappingPanels, PanelContent } from './components/swapping-panels.web';

export {
  ConsoleSurface,
  StepSidebar,
  WizardLayout,
  InfoStrip,
  FilePickerButton,
} from './components/console-patterns.web';

export { CardActionsMenu } from './components/card-actions-menu.web';
export { HotelSwitch } from './components/hotel-switch.web';
export type { HotelSwitchOption } from './components/hotel-switch.web';
export { StatCard, ChartCard, NoticeCard, PageIntro } from './components/desktop-dashboard.web';
export type { StatTone, NoticeTone } from './components/desktop-dashboard.web';
export { HelpTip } from './components/help-tip';
export type { HelpContent } from './components/help-content';
/** Class names for list pages: outer card, toolbar, search/filter slots, flat table, footer and states. */
export { default as surfaceStyles } from './components/desktop-surface.module.css';

export { StepperField } from './components/stepper-field.web';
export { Pagination, usePagination, PAGE_SIZE, PAGE_SIZES } from './components/pager.web';
export type { PaginationProps } from './components/pager.web';
export { DesktopPresentation } from './components/desktop-presentation.web';
export { ControlDensityProvider, type ControlDensity } from './components/control-density';
export { SelectField } from './components/desktop-select-field.web';
export type { DesktopSelectFieldProps } from './components/desktop-select-field.web';
export { ChoiceField } from './components/choice-field.web';
export { RadioCardGroup } from './components/radio-card-group.web';
export { useReducedMotion } from './components/use-reduced-motion';
export type { RadioCardOption } from './components/radio-card-group.web';
export { SearchFilters } from './components/search-filters.web';
export type { ChoiceFieldProps } from './components/choice-field.web';
export { SettingsSection, SettingsReadGroup, SettingsEditorActions } from './components/settings-section.web';

export { MessageBubble } from './components/message-bubble.web';

// Heat presentation reused from feat/ai-engine; callers supply the meaning of the heat.
export { HeatBadge } from './components/heat-badge';
export { useBpmnMapPalette } from './components/bpmn-map-palette';
export type { HeatBadgeProps } from './components/heat-strip.types';

export { StatementDocument, type StatementDocumentData } from './components/statement-document.web';

export {
  AssistantProgress,
  AssistantWorkspace,
  AssistantHistory,
  AssistantUsage,
  AssistantHeading,
  AssistantTranscript,
  AssistantMessage,
  AssistantAction,
  AssistantCitation,
  AssistantTable,
  AssistantWelcome,
  AssistantComposer,
} from './components/assistant-chat.web';
export { AssistantMarkdown } from './components/assistant-markdown.web';
export { ActivityRail } from './components/activity-rail.web';
export type { ActivityRailConnector, ActivityRailItem } from './components/activity-rail.web';
export { BranchGraph } from './components/branch-graph.web';
export type { BranchGraphNode, BranchGraphEdge, BranchGraphMove } from './components/branch-graph.web';
