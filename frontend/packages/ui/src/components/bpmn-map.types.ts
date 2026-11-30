export interface BpmnMapBounds {
  x: number;
  y: number;
  width: number;
  height: number;
}
export interface BpmnMapNode {
  id: string;
  /** BPMN element local name, e.g. `userTask`, `exclusiveGateway`, `lane`. Unknown kinds draw as a plain box. */
  type: string;
  name: string | null;
  eventDefinition: string | null;
  bounds: BpmnMapBounds;
  labelBounds: BpmnMapBounds | null;
}
export interface BpmnMapEdge {
  id: string;
  name: string | null;
  waypoints: { x: number; y: number }[];
  labelBounds: BpmnMapBounds | null;
}
export type BpmnMapTone = 'danger' | 'alert' | 'warning' | 'success';
/** `hue` picks one of the map's token colors, so a case keeps its color wherever it is drawn. */
export interface BpmnMapToken {
  id: string;
  hue: number;
  /** Show a pause mark inside a standing token; it stays on its actual workflow node. */
  paused?: boolean;
}
/** A token travelling `points` in diagram coordinates; one point makes it appear in place. An ended token fades out where it stops. */
export interface BpmnMapMove extends BpmnMapToken {
  points: { x: number; y: number }[];
  /** Steps the route covers; the travel time grows with it. */
  hops: number;
  ending: 'completed' | 'cancelled' | null;
}
export interface BpmnMapProps {
  nodes: BpmnMapNode[];
  edges: BpmnMapEdge[];
  /** Accessible description of the whole diagram. */
  label: string;
  /** Heat by node or edge id; elements left out keep the neutral surface. */
  tones?: Record<string, BpmnMapTone>;
  /** Count badge by node id; zero and missing draw nothing. */
  counts?: Record<string, number>;
  /** Tokens standing on a node, by node id, in display order. A node with tokens shows them instead of its count badge. */
  tokens?: Record<string, BpmnMapToken[]>;
  /** Tokens in flight. Each is drawn until `onMoveEnd` reports it; with reduced motion it ends at once. */
  moves?: BpmnMapMove[];
  onMoveEnd?: (id: string) => void;
  selectedId?: string | null;
  /** Called for tasks, events and gateways; pools, lanes and flows are not selectable. */
  onSelect?: (id: string) => void;
  /**
   * Multiplies the diagram's own coordinate size. `'fit'` (web) shows the whole width of the diagram in its box, never
   * larger than its own size, as bpmn.io's fit-viewport, and never smaller than `bpmnFitMinScale` so labels stay
   * readable; a narrower box scrolls (and drags) sideways. Native draws it at its own size.
   */
  scale?: number | 'fit';
}
