'use client';

import { useEffect, useState, type ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import { clearBookingRequest } from '@/booking/client-request';

type State = 'paying' | 'confirmed' | 'slotLost' | 'tooLate' | 'pending';

const POLL_EVERY_MS = 2000;
const POLL_FOR_MS = 60_000;

// While the payment provider tells the site about the payment, the page asks for the booking's status. The page draws the icon
// shown once the booking is confirmed.
export function SuccessStatus({ checkout, booked, confirmedIcon }: { checkout: string; booked: boolean; confirmedIcon: ReactNode }) {
  const t = useTranslations('ReserveSuccess');
  const [state, setState] = useState<State>(checkout ? 'paying' : booked ? 'confirmed' : 'pending');

  useEffect(() => {
    if (state === 'confirmed') {
      window.sessionStorage.removeItem('shop.basket');
      clearBookingRequest();
    }
  }, [state]);

  useEffect(() => {
    if (!checkout) return undefined;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const started = Date.now();
    async function poll() {
      try {
        const response = await fetch(`/api/reservations/status?checkout=${encodeURIComponent(checkout)}`, { cache: 'no-store' });
        if (response.ok) {
           const body = (await response.json()) as { status?: string; cancelReason?: string };
           if (body.status === 'cancelled') clearBookingRequest();
          const settled: State | null = body.status === 'confirmed' || body.status === 'completed' ? 'confirmed'
            : body.status !== 'cancelled' ? null
            : body.cancelReason === 'slot_lost' ? 'slotLost' : body.cancelReason === 'too_late' ? 'tooLate' : 'pending';
          if (settled) {
            if (!stopped) setState(settled);
            return;
          }
        }
      } catch {
        // Asked again below.
      }
      if (stopped) return;
      if (Date.now() - started >= POLL_FOR_MS) {
        setState('pending');
        return;
      }
      timer = setTimeout(poll, POLL_EVERY_MS);
    }
    void poll();
    return () => {
      stopped = true;
      if (timer) clearTimeout(timer);
    };
  }, [checkout]);

  const tone = state === 'confirmed' ? 'text-lg text-shop-text-soft' : state === 'slotLost' || state === 'tooLate' ? 'text-shop-error' : 'text-shop-muted';
  return (
    <>
      {state === 'confirmed' && <div className="mb-4 flex justify-center text-shop-success">{confirmedIcon}</div>}
      <p role="status" className={tone}>
        {t(state)}
      </p>
    </>
  );
}
