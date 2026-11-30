import { useMemo } from 'react';
import { bpmnFitMinScale, bpmnTokenColor, buildBpmnScene } from '../lib/bpmn-scene';
import { BpmnMapMoveDot } from './bpmn-map-move';
import { useBpmnMapPalette } from './bpmn-map-palette';
import type { BpmnMapProps } from './bpmn-map.types';
import { HorizontalScroll } from './horizontal-scroll';

/** BPMN diagram drawn from its own DI coordinates; the SVG canvas is the only coordinate-positioned surface. */
export function BpmnMap({
  nodes,
  edges,
  label,
  tones,
  counts,
  tokens,
  moves,
  onMoveEnd,
  selectedId,
  onSelect,
  scale = 1,
}: BpmnMapProps) {
  const palette = useBpmnMapPalette();
  const scene = useMemo(
    () => buildBpmnScene({ nodes, edges, palette, tones, counts, tokens, selectedId }),
    [nodes, edges, palette, tones, counts, tokens, selectedId],
  );
  return (
    <HorizontalScroll label={label}>
      <svg
        role="img"
        aria-label={label}
        viewBox={scene.viewBox}
        width={scale === 'fit' ? undefined : scene.width * scale}
        height={scale === 'fit' ? undefined : scene.height * scale}
        style={
          scale === 'fit'
            ? {
                display: 'block',
                flexShrink: 0,
                width: '100%',
                minWidth: Math.round(scene.width * bpmnFitMinScale),
                maxWidth: scene.width,
                height: 'auto',
                aspectRatio: `${scene.width} / ${scene.height}`,
                alignSelf: 'flex-start',
              }
            : { display: 'block', flexShrink: 0 }
        }
      >
        {scene.ops.map((op) => {
          const press =
            op.targetId && onSelect
              ? { onClick: () => onSelect(op.targetId as string), style: { cursor: 'pointer' } }
              : {};
          if (op.tag === 'rect')
            return (
              <rect
                key={op.key}
                x={op.x}
                y={op.y}
                width={op.width}
                height={op.height}
                rx={op.rx}
                fill={op.fill}
                stroke={op.stroke}
                strokeWidth={op.strokeWidth}
                {...press}
              />
            );
          if (op.tag === 'circle')
            return (
              <circle
                key={op.key}
                cx={op.cx}
                cy={op.cy}
                r={op.r}
                fill={op.fill}
                stroke={op.stroke}
                strokeWidth={op.strokeWidth}
                {...press}
              />
            );
          if (op.tag === 'path')
            return (
              <path
                key={op.key}
                d={op.d}
                fill={op.fill}
                stroke={op.stroke}
                strokeWidth={op.strokeWidth}
                strokeLinejoin="round"
                {...press}
              />
            );
          return (
            <text
              key={op.key}
              x={op.x}
              y={op.y}
              fontSize={op.fontSize}
              fontWeight={op.weight}
              fill={op.fill}
              textAnchor={op.anchor}
              transform={op.rotate === undefined ? undefined : `rotate(${op.rotate} ${op.x} ${op.y})`}
              {...press}
            >
              {op.text}
            </text>
          );
        })}
        {moves?.map((move) => (
          <BpmnMapMoveDot
            key={move.id}
            move={move}
            color={bpmnTokenColor(palette, move.hue)}
            ring={palette.surface}
            danger={palette.tones.danger.stroke}
            onEnd={onMoveEnd}
          />
        ))}
      </svg>
    </HorizontalScroll>
  );
}
