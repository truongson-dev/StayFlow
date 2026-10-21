import { useMemo } from 'react';
import { useTheme } from 'tamagui';
import { applicationColors, bpmnTokenColors } from '../application-colors';
import type { BpmnScenePalette } from '../lib/bpmn-scene';

/** SVG paint cannot consume Tamagui tokens, so semantic roles are resolved from the active theme. */
export function useBpmnMapPalette(): BpmnScenePalette {
  const theme = useTheme();
  const value = (role: keyof typeof theme) => String(theme[role]?.val);
  const resolved = [
    value('background'),
    value('borderColor'),
    value('color'),
    value('muted'),
    value('primary'),
    value('primaryForeground'),
    value('desktopDangerSurface'),
    value('desktopDangerText'),
    value('desktopWarningSurface'),
    value('desktopWarningText'),
    value('mobileWarningSurface'),
    value('mobileWarningText'),
    value('desktopSuccessSurface'),
    value('desktopSuccessText'),
    value('desktopInfoIconSurface'),
    value('desktopSelectionBorder'),
  ];
  const key = resolved.join('|');
  return useMemo(() => {
    const [
      surface = '',
      border = '',
      text = '',
      muted = '',
      primary = '',
      onPrimary = '',
      dangerFill = '',
      dangerStroke = '',
      alertFill = '',
      alertStroke = '',
      warningFill = '',
      warningStroke = '',
      successFill = '',
      successStroke = '',
      calmFill = '',
      calmStroke = '',
    ] = key.split('|');
    return {
      surface,
      border,
      text,
      muted,
      primary,
      onPrimary,
      onTone: applicationColors.feedText,
      tokens: bpmnTokenColors,
      tones: {
        danger: { fill: dangerFill, stroke: dangerStroke },
        alert: { fill: alertFill, stroke: alertStroke },
        warning: { fill: warningFill, stroke: warningStroke },
        success: { fill: successFill, stroke: successStroke },
      },
      calm: { fill: calmFill, stroke: calmStroke },
    };
  }, [key]);
}
