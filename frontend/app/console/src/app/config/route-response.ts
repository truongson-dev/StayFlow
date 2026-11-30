import { NextResponse, type NextRequest } from 'next/server';
import { isKnownConsolePath } from './known-route';

/** Decide an unknown screen before the persistent shell streams, so its HTTP status is also 404. */
export function consoleRouteResponse(request: NextRequest) {
  if (isKnownConsolePath(request.nextUrl.pathname)) return NextResponse.next();
  return NextResponse.next({ status: 404 });
}
