import type { RoomType } from '@repo/entities/property';
import type { HttpClient } from '@repo/shared/api';
import type { RoomTypeSave } from '@/widgets/room-type-editor';
import type { CatalogFeature } from './use-catalog-crud';

/** What one save carries: the editor's room type and prices, and the room type an earlier attempt already created. */
export interface RoomTypeSubmission extends RoomTypeSave {
  created?: RoomType;
}

export interface RoomTypeWorkflowDependencies {
  client: HttpClient;
  sessionScope: string;
  accommodationId: string;
  getScope: () => string | null;
}

/**
 * The room type steps the catalog screens run, composed by the App layer from the room type and room rate features.
 * `onCreated` receives the room type as soon as it exists, before its prices are saved, so the screen can keep it
 * when the prices are refused.
 */
export type RoomTypeWorkflow = (
  dependencies: RoomTypeWorkflowDependencies,
  onCreated: (roomType: RoomType) => void,
) => CatalogFeature<RoomType, RoomTypeSubmission>;
