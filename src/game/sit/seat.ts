// The contract between the sit mechanic and the districts that place seats (benches, seat walls,
// kopitiam stools, steps). Districts export their seats; the sit builder makes E sit you on the
// nearest free one. Local metres in the district's frame.
export type Seat = {
  /** Centre of the seating surface. */
  x: number
  z: number
  /** Height of the seating surface above the ground, metres. */
  h: number
  /** The direction a seated person faces, radians (0 = +Z, like the player's yaw). */
  yaw: number
  /** Usable width along the seat, metres: room for floor(w / 0.6) people side by side. */
  w: number
}
