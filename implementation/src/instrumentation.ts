// Run once as the server starts: a PIN, a signing secret or the calendar's token that its component refuses stops the shop,
// so it never runs with one. The check is in the Node.js server only; the imports stay inside its branch, so the edge build
// leaves them out.
export async function register(): Promise<void> {
  if (process.env.NEXT_RUNTIME === 'nodejs') {
    const [{ accessProblems }, { verificationProblems }, { calendarProblems }, { recordsProblems }] = await Promise.all([
      import('./features/access'), import('./features/email-verification'), import('./features/calendar'), import('./features/records'),
    ]);
    const problems = [...accessProblems(), ...verificationProblems(), ...calendarProblems(), ...recordsProblems()];
    if (problems.length > 0) {
      console.error(`The shop does not start: ${problems.join('; ')}.`);
      process.exit(1);
    }
  }
}
