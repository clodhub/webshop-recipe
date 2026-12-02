'use client';

import { useEffect, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Button, ButtonLink, Card, Container } from '@/ui/primitives';
import { CHANNEL, PENDING, pendingFor } from './verification';

type State = 'checking' | 'confirmed' | 'elsewhere' | 'failed';

// Where the link in the confirmation email leads. In the browser that asked for the code it confirms the address and
// tells the purchase tab; in another browser or device it shows the code to type there instead, so the code stays usable.
export function VerifyLanding({ email, code, giftCardsPath }: { email: string; code: string; giftCardsPath: string | null }) {
  const t = useTranslations('GiftCards');
  const [state, setState] = useState<State>('checking');
  const [busy, setBusy] = useState(false);
  const started = useRef(false);

  async function confirm(): Promise<boolean> {
    const response = await fetch('/api/email-verify/confirm', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, code }) }).catch(() => null);
    if (!response?.ok) return false;
    try {
      const channel = new BroadcastChannel(CHANNEL);
      channel.postMessage({ email: email.trim().toLowerCase() });
      channel.close();
    } catch {
      // The purchase tab also asks the server, so it continues without the announcement.
    }
    try {
      localStorage.removeItem(PENDING);
    } catch {
      // Nothing was kept.
    }
    return true;
  }

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    window.history.replaceState(null, '', window.location.pathname);
    if (!pendingFor(email)) return setState('elsewhere');
    void confirm().then((done) => setState(done ? 'confirmed' : 'failed'));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function confirmHere() {
    setBusy(true);
    const done = await confirm();
    setBusy(false);
    setState(done ? 'confirmed' : 'failed');
  }

  return (
    <main>
      <Container className="py-20">
        <Card padding="lg" className="mx-auto max-w-md text-center">
          {state === 'checking' && <p className="text-text-muted">{t('landingChecking')}</p>}
          {state === 'confirmed' && (
            <>
              <h1 className="font-heading text-2xl font-bold text-text-secondary">{t('landingConfirmedTitle')}</h1>
              <p className="mt-4 text-text-muted">{t('landingConfirmed', { email })}</p>
              {giftCardsPath && <ButtonLink href={giftCardsPath} variant="secondary" className="mt-6">{t('landingBack')}</ButtonLink>}
            </>
          )}
          {state === 'elsewhere' && (
            <>
              <h1 className="font-heading text-2xl font-bold text-text-secondary">{t('landingElsewhereTitle')}</h1>
              <p className="mt-4 text-text-muted">{t('landingElsewhere')}</p>
              <p className="mt-6 font-mono text-3xl tracking-widest text-action-primary">{code}</p>
              <Button variant="ghost" className="mt-6" disabled={busy} onClick={confirmHere}>{t('landingConfirmHere')}</Button>
            </>
          )}
          {state === 'failed' && (
            <>
              <h1 className="font-heading text-2xl font-bold text-text-secondary">{t('landingFailedTitle')}</h1>
              <p className="mt-4 text-text-muted">{t('landingFailed')}</p>
              {giftCardsPath && <ButtonLink href={giftCardsPath} variant="secondary" className="mt-6">{t('landingBack')}</ButtonLink>}
            </>
          )}
        </Card>
      </Container>
    </main>
  );
}
