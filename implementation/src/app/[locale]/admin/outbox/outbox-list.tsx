'use client';

import { useCallback, useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Button, Card, Notice } from '@/ui/primitives';

type Message = { to: string[]; subject: string; html: string; text: string | null };

// The web addresses an email links to, in order, each once.
function linksOf(html: string): string[] {
  const found = [...html.matchAll(/href="([^"]+)"/g)].map((match) => match[1].replace(/&amp;/g, '&'));
  return [...new Set(found)].filter((href) => /^https?:\/\//.test(href));
}

export function OutboxList() {
  const t = useTranslations('Outbox');
  const [messages, setMessages] = useState<Message[] | null>(null);
  const [failed, setFailed] = useState(false);

  const load = useCallback(async () => {
    const response = await fetch('/api/admin/outbox', { cache: 'no-store' }).catch(() => null);
    if (!response?.ok) {
      setFailed(true);
      return;
    }
    setFailed(false);
    setMessages(((await response.json()) as { messages: Message[] }).messages);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <div className="space-y-6">
      <Button variant="secondary" size="sm" onClick={() => void load()}>
        {t('refresh')}
      </Button>
      {failed && <Notice tone="error">{t('failed')}</Notice>}
      {messages && messages.length === 0 && <p className="text-text-muted">{t('empty')}</p>}
      {messages?.map((message, index) => {
        const links = linksOf(message.html);
        return (
          <Card key={`${messages.length - index}`}>
            <p className="text-sm text-text-muted">
              {t('to')}: {message.to.join(', ')}
            </p>
            <h2 className="mt-1 text-lg font-medium text-text-primary">{message.subject}</h2>
            <p className="mt-4 text-sm font-medium text-text-secondary">{t('links')}</p>
            {links.length ? (
              <ul className="mt-1 space-y-1 text-sm">
                {links.map((href) => (
                  <li key={href}>
                    <a href={href} className="break-all text-action-primary underline">
                      {href}
                    </a>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-1 text-sm text-text-muted">{t('noLinks')}</p>
            )}
            <iframe title={message.subject} sandbox="" srcDoc={message.html} className="mt-4 h-96 w-full rounded-md border border-border-default bg-white" />
          </Card>
        );
      })}
    </div>
  );
}
