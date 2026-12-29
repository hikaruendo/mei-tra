interface NamedSeat {
  name: string;
  isCOM?: boolean;
}

const NUMBERED = /^COM \d+$/;

/** 'COM 1', 'COM 2'…: the lowest number no other seat of the table is using. */
export function nextComName(seats: readonly Pick<NamedSeat, 'name'>[]): string {
  const taken = new Set(seats.map((seat) => seat.name));
  let number = 1;
  while (taken.has(`COM ${number}`)) number++;
  return `COM ${number}`;
}

/** The number in a COM's name, or null for any other name. */
export function comNumber(name: string | undefined): number | null {
  return NUMBERED.test(name ?? '') ? Number(name?.slice('COM '.length)) : null;
}

/**
 * The COM that gives its seat to a newcomer in the waiting room: COM 3 before
 * COM 1, so the personalities a host chose from the top stay the longest.
 */
export function lastNumberedCom<T extends Pick<NamedSeat, 'name'>>(
  coms: readonly T[],
): T | undefined {
  const number = (com: T) => comNumber(com.name) ?? 0;
  return coms.reduce<T | undefined>(
    (last, com) => (last && number(last) >= number(com) ? last : com),
    undefined,
  );
}

/** Numbers the COMs that share a name, such as the plain 'COM' of older rooms. */
export function numberComs(seats: NamedSeat[]): void {
  const seen = new Set<string>();
  for (const seat of seats) {
    if (!seat.isCOM) continue;
    if (!NUMBERED.test(seat.name) || seen.has(seat.name)) {
      seat.name = nextComName(seats);
    }
    seen.add(seat.name);
  }
}
