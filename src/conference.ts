// conference.ts — SODMUN V dates, venue, rooms and the schedule.
// Everything here is plain data: change a room, time or place and the
// Schedule page and home screen pick it up.

export const VENUE = 'Lycée Français International AFLEC, Oud Metha';

// ── Committee rooms ──────────────────────────────────────────────────────
// Where each committee sits (SODMUN V room allocations). Shown on that
// committee's schedule and on its members' home screen.
export const COMMITTEE_ROOMS: Record<string, string> = {
  GA1:        'Room A122',   // 31 seats
  GA2:        'Room A038',   // 31 seats
  UNSC:       'Committee room',   // no room given yet
  UNHRC:      'Room A113',   // 32 seats
  UNCSW:      'Room A120',   // 29 seats
  IAEA:       'Room A118',   // 27 seats
  CCPCJ:      'Room A119',   // 28 seats
  IPC:        'Room A137',   // 26 seats
  'UNODC Jr': 'Room A112',   // 33 seats
  'UNSC Jr':  'Room A124',   // 29 seats
  CSC:        'Room A132',   // 29 seats
  TWH:        'Room A130',   // 26 seats
  Doomsday:   'Room A123',   // 32 seats
  FCC:        'Room A131',   // 28 seats
  FIFA:       'Room A142',   // 28 seats
  HP:         'Room A129',   // 30 seats
  UKFC:       'Room A028',   // big table
  ICC:        'Room A136',   // 28 seats
  ES:         'Room A133',   // 30 seats (takes tables from ICC)
  F1:         'Room A121',   // 27 seats
};
/** Shown to people with no committee room of their own (Secretariat, admins). */
export const DEFAULT_ROOM = 'Committee rooms';
export const roomFor = (committee?: string | null) =>
  (committee && COMMITTEE_ROOMS[committee]) || DEFAULT_ROOM;

// ── Other places ─────────────────────────────────────────────────────────
export const PLACES = {
  reception:  'Reception',
  auditorium: 'Auditorium',
  diningHall: 'Dining Hall',
  canteen:    'Canteen',
  mph:        'MPH',
};

// ── Batches ──────────────────────────────────────────────────────────────
export type BatchId = 1 | 2;
export const BATCHES: Record<BatchId, string[]> = {
  1: ['GA1', 'GA2', 'UNHRC', 'UNCSW', 'IAEA', 'TWH', 'FCC', 'IPC', 'UNSC', 'UKFC'],
  2: ['UNODC Jr', 'UNSC Jr', 'Doomsday', 'CCPCJ', 'F1', 'FIFA', 'HP', 'CSC', 'ICC', 'ES'],
};
export const batchOf = (committee?: string | null): BatchId | null =>
  committee ? (([1, 2] as BatchId[]).find(b => BATCHES[b].includes(committee)) ?? null) : null;

// ── Schedule ─────────────────────────────────────────────────────────────
// Times are 24-hour Gulf Standard Time. No `end` means "onwards".
// place ROOM means the viewer's own committee room.
export const ROOM = 'ROOM' as const;
export type Session = { title: string; start: string; end?: string; place: string };
export type Day = { date: string; label: string; sessions: Session[] };

const P = PLACES;
const s = (title: string, start: string, end: string | undefined, place: string): Session => ({ title, start, end, place });

const DAY_1: Session[] = [
  s('Registration',        '14:30', '15:30', P.reception),
  s('Opening Ceremony',    '15:30', '17:00', P.auditorium),
  s('Committee Session 1', '17:00', '19:00', ROOM),
  s('Dispersal',           '19:00', undefined, P.reception),
];

export const SCHEDULE: Record<BatchId, Day[]> = {
  1: [
    { date: '2026-12-11', label: 'Day 1', sessions: DAY_1 },
    { date: '2026-12-12', label: 'Day 2', sessions: [
      s('Registration',          '08:30', '09:00', P.reception),
      s('Committee Session 2',   '09:00', '12:00', ROOM),
      s('Break (food provided)', '12:00', '12:30', P.diningHall),
      s('Committee Session 3',   '12:30', '15:00', ROOM),
      s('Lunch (food provided)', '15:00', '16:00', P.diningHall),
      s('Committee Session 4',   '16:00', '17:30', ROOM),
      s('Socials',               '17:30', '20:00', P.mph),
      s('Dispersal',             '20:00', undefined, P.reception),
    ] },
    { date: '2026-12-13', label: 'Day 3', sessions: [
      s('Registration',        '09:30', '10:00', P.reception),
      s('Committee Session 5', '10:00', '12:00', ROOM),
      s('Break',               '12:00', '12:30', P.canteen),
      s('Committee Session 6', '12:30', '14:30', ROOM),
      s('Lunch',               '14:30', '15:30', P.canteen),
      s('Committee Session 7', '15:30', '17:00', ROOM),
      s('Closing Ceremony',    '17:15', '19:30', P.auditorium),
      s('Dispersal',           '19:30', undefined, P.reception),
    ] },
  ],
  2: [
    { date: '2026-12-11', label: 'Day 1', sessions: DAY_1 },
    { date: '2026-12-12', label: 'Day 2', sessions: [
      s('Registration',          '08:30', '09:00', P.reception),
      s('Committee Session 2',   '09:00', '12:30', ROOM),
      s('Break (food provided)', '12:30', '13:00', P.diningHall),
      s('Committee Session 3',   '13:00', '15:30', ROOM),
      s('Lunch (food provided)', '15:30', '16:30', P.diningHall),
      s('Committee Session 4',   '16:30', '17:30', ROOM),
      s('Internal Socials',      '17:30', '20:00', P.mph),
      s('Dispersal',             '20:00', undefined, P.reception),
    ] },
    { date: '2026-12-13', label: 'Day 3', sessions: [
      s('Registration',        '09:30', '10:00', P.reception),
      s('Committee Session 5', '10:00', '12:30', ROOM),
      s('Break',               '12:30', '13:00', P.canteen),
      s('Committee Session 6', '13:00', '15:00', ROOM),
      s('Lunch',               '15:00', '16:00', P.canteen),
      s('Committee Session 7', '16:00', '17:00', ROOM),
      s('Closing Ceremony',    '17:15', '19:30', P.auditorium),
      s('Dispersal',           '19:30', undefined, P.reception),
    ] },
  ],
};

/** Conference days, for the home screen countdown. */
export const DAYS: { date: string; label: string }[] = SCHEDULE[1].map(d => ({ date: d.date, label: d.label }));
