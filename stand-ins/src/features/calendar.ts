// Stand-in for the calendar when the design leaves out the calendar slot (the site takes no bookings): no calendar, no feed.
export const calendarOffered = false;

export function calendarProblems(): string[] {
  return [];
}

export async function calendar(): Promise<null> {
  return null;
}

export function calendarNames(): { bookings: string; travel?: string; busy: string[] } {
  return { bookings: 'bookings', busy: ['bookings'] };
}

export async function calendarFeed(token: string, from: Date, to: Date): Promise<string | null> {
  void token;
  void from;
  void to;
  return null;
}
