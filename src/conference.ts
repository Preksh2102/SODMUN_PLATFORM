// conference.ts — SODMUN V dates and venue (used on the home screen).
export const VENUE = 'Lycée Français International AFLEC, Oud Metha';
export type Session = { time: string; title: string; place?: string };
export const DAYS: { date: string; label: string; sessions: Session[] }[] = [
  { date: '2026-12-11', label: 'Day 1', sessions: [] },
  { date: '2026-12-12', label: 'Day 2', sessions: [] },
  { date: '2026-12-13', label: 'Day 3', sessions: [] },
];
