export function addPunch(previous, ordinal) {
  const punch = { number: ordinal, x: 20 + 16 * ((ordinal - 1) % 9), y: ordinal <= 9 ? 24 : 44 };
  return [...previous, punch];
}

export function punchCount(punches) {
  return punches.length + (punches.length === 1 ? " punch" : " punches");
}