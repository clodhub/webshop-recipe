type Context = { organisationId: string; actorId: string; permissions: string[] };
type AllocationService = {
  hold(context: Context, key: string, input: { resourceId: string; window: { kind: 'interval'; startsAt: string; endsAt: string }; quantity: number; expiresAt: string; reference: string }): Promise<{ id: string }>;
  confirm(context: Context, key: string, id: string): Promise<unknown>;
  release(context: Context, key: string, id: string): Promise<unknown>;
};

export function checkCapacityDeployment(env: Record<string, string | undefined>) {
  if (env.VERCEL || env.NETLIFY) throw new Error('Booking requires a configured shared durable capacity provider on this host');
}

export function bookingCapacity(service: AllocationService, context: Context, resourceId: string) {
  return {
    async hold(reference: string, start: Date, end: Date, expiresAt: Date) {
      const allocation = await service.hold(context, `hold:${reference}`, {
        resourceId, window: { kind: 'interval', startsAt: start.toISOString(), endsAt: end.toISOString() },
        quantity: 1, expiresAt: expiresAt.toISOString(), reference,
      });
      return allocation.id;
    },
    async confirm(id: string) { await service.confirm(context, `confirm:${id}`, id); },
    async release(id: string) { await service.release(context, `release:${id}`, id); },
  };
}
