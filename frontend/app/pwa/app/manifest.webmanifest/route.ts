import { basePath, guestManifestResponse } from '@/app/config';

export function GET(request: Request) {
  return guestManifestResponse(request, basePath);
}
