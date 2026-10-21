import { useMemo } from 'react';
import Svg, { Circle, Path, Rect, Text as SvgText } from 'react-native-svg';
import { bpmnTokenColor, buildBpmnScene } from '../lib/bpmn-scene';
import { BpmnMapMoveDot } from './bpmn-map-move';
import { useBpmnMapPalette } from './bpmn-map-palette';
import type { BpmnMapProps } from './bpmn-map.types';
import { HorizontalScroll } from './horizontal-scroll';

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
      <Svg
        accessible
        accessibilityLabel={label}
        viewBox={scene.viewBox}
        width={scene.width * (scale === 'fit' ? 1 : scale)}
        height={scene.height * (scale === 'fit' ? 1 : scale)}
      >
        {scene.ops.map((op) => {
          const press = op.targetId && onSelect ? { onPress: () => onSelect(op.targetId as string) } : {};
          if (op.tag === 'rect')
            return (
              <Rect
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
              <Circle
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
              <Path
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
            <SvgText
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
            </SvgText>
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
      </Svg>
    </HorizontalScroll>
  );
}
