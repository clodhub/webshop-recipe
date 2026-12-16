import { getTranslations, setRequestLocale } from 'next-intl/server';
import { Container, SectionHeading } from '@/ui/primitives';
import { PinGate } from '@/ui/pin-gate';
import { activeSchedule, bookingCalendar } from '@/features/hours';
import { text } from '@/content';
import { ScheduleSwitch, type ScheduleCard } from './schedule-switch';

export const dynamic = 'force-dynamic';

type Props = { params: Promise<{ locale: string }> };

// Monday first; 1 January 2024 was a Monday.
const WEEK = [1, 2, 3, 4, 5, 6, 0];

// The owner's page for the weeks of opening hours in content/shop.json: which one is in force, and switching to another.
export default async function AdminSchedulePage({ params }: Props) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations('ScheduleAdmin');
  const { schedule: active, updatedAt } = await activeSchedule();
  const dayName = (day: number) => new Intl.DateTimeFormat(locale, { weekday: 'long', timeZone: 'UTC' }).format(new Date(Date.UTC(2024, 0, day === 0 ? 7 : day)));
  const cards: ScheduleCard[] = bookingCalendar.schedules.map((schedule) => ({
    id: schedule.id,
    name: text(schedule.name, locale) || schedule.id,
    days: WEEK.map((day) => {
      const windows = schedule.hours[String(day)] ?? [];
      return {
        name: dayName(day),
        hours: windows.length ? windows.map((window) => `${window.open}-${window.close}`).join(', ') : schedule.byAppointmentDays?.includes(day) ? t('byAppointment') : t('closed'),
      };
    }),
  }));
  return (
    <PinGate role="admin" title={t('title')}>
      <main>
        <Container className="py-16">
          <div className="mx-auto max-w-4xl">
            <SectionHeading as="h1">{t('title')}</SectionHeading>
            <p className="mb-8 mt-4 text-shop-muted">{t('intro')}</p>
            <ScheduleSwitch cards={cards} active={active.id} updatedAt={updatedAt ? updatedAt.toISOString() : null} timeZone={bookingCalendar.timeZone} />
          </div>
        </Container>
      </main>
    </PinGate>
  );
}
