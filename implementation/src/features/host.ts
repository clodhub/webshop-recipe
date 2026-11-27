// The host the shop runs on (site-host's provider setting), which decides the header a client's address is read from.
import { installedSettings } from '../../components/site-host/server/index.ts';
import { clientAddress, networkOf } from '../lib/client.ts';

export const hostProvider: string = installedSettings().provider;

// The address of the client that sent the request, as the host wrote it.
export const clientOf = (request: Request): string => clientAddress(request.headers, hostProvider);

// What the shop's limits count a client's requests under: its address, an IPv6 address by its /64.
export const clientKey = (request: Request): string => networkOf(clientOf(request));
