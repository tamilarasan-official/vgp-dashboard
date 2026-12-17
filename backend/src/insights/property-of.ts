/** The three VGP properties a feedback report can belong to (stored in upload.company). */
export const FEEDBACK_PROPERTIES = [
  { code: 'WW', name: 'Wonder World' },
  { code: 'IR', name: 'Ice Rink' },
  { code: 'VEL', name: 'Velocity' },
] as const;
export type FeedbackProp = (typeof FEEDBACK_PROPERTIES)[number]['code'];

/** Which property a survey upload is about: the property chosen on upload, else guessed from its note and file name. */
export function propertyOf(u: { company?: string | null; note?: string | null; fileName: string }): FeedbackProp {
  const chosen = FEEDBACK_PROPERTIES.find((p) => p.name === u.company || p.code === u.company);
  if (chosen) return chosen.code;
  const s = `${u.note ?? ''} ${u.fileName}`;
  if (/ice|rink|skat/i.test(s)) return 'IR';
  if (/velocity|\bvel\b|arcade|bowling/i.test(s)) return 'VEL';
  return 'WW';
}
export const propertyName = (code: FeedbackProp) => FEEDBACK_PROPERTIES.find((p) => p.code === code)!.name;
