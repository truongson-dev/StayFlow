import { useMemo, useState } from 'react';
import { BpmnMap } from '@di/ui';
import { processMapHeat, type ProcessActivity, type ProcessMap } from '@repo/entities/process-map';
import { useConsoleText } from '@/shared/i18n';
import { useProcessTokens } from '../model/use-process-tokens';
import styles from './process-live.module.css';

const MIN_ZOOM = 50;
const MAX_ZOOM = 150;
const ZOOM_STEP = 10;

/** The whole BPMN drawing with its lanes, the steps in their heat and the running cases as tokens along the flows. */
export function ProcessFullMap({ map, activity }: { map: ProcessMap; activity?: ProcessActivity }) {
  const { t } = useConsoleText();
  // Null fits the drawing's width in the card; a percent zooms in for detail.
  const [zoom, setZoom] = useState<number | null>(null);
  const heat = useMemo(() => processMapHeat(map), [map]);
  const { tokens, moves, finishMove } = useProcessTokens(map, activity);
  const counts = Object.fromEntries(Object.entries(tokens).map(([id, items]) => [id, items.length]));
  return (
    <div className={styles.fullMap}>
      <div className={styles.period} role="group" aria-label={t('Thu phóng sơ đồ')}>
        <button
          type="button"
          aria-label={t('Thu nhỏ')}
          disabled={zoom === null}
          onClick={() => setZoom(zoom === null || zoom <= MIN_ZOOM ? null : zoom - ZOOM_STEP)}
        >
          −
        </button>
        <span>{zoom === null ? t('Vừa khung') : `${zoom}%`}</span>
        <button
          type="button"
          aria-label={t('Phóng to')}
          disabled={zoom === MAX_ZOOM}
          onClick={() => setZoom(zoom === null ? 100 : Math.min(MAX_ZOOM, zoom + ZOOM_STEP))}
        >
          +
        </button>
      </div>
      <div className={styles.fullMapBoard}>
        <BpmnMap
          label={t('Sơ đồ quy trình {0}', map.name)}
          nodes={map.nodes}
          edges={map.edges}
          tones={heat}
          counts={counts}
          tokens={tokens}
          moves={moves}
          onMoveEnd={finishMove}
          scale={zoom === null ? 'fit' : zoom / 100}
        />
      </div>
    </div>
  );
}
