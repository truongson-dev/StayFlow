declare const __DEV__: boolean;

/** Development-only sample content. Production bundles always resolve this to false. */
export const developmentPreviewEnabled = typeof __DEV__ === 'boolean' && __DEV__;

const previewPrefix = 'mobile-preview:';

export function developmentPreviewId(value: string) {
  return `${previewPrefix}${value}`;
}

export function isDevelopmentPreviewId(value: string) {
  return value.startsWith(previewPrefix);
}

export { developmentTasks } from './tasks-preview';
