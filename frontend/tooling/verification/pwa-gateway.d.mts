import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';

export function startPwaGateway(nextPort: number, backendUrl: string, options?: { guest?: boolean }): Promise<Server>;
export function pwaGatewayAddress(server: Server): AddressInfo | string | null;
