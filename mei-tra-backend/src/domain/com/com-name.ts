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
