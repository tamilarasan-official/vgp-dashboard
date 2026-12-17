/* Reading a survey export whose layout we do not control: find rating questions and written comments,
   and leave out anything that identifies a visitor. */
export type Cell = string | number | null;
export type Sheet = { name: string; rows: Cell[][] };

export const THEMES = {
  toilets: 'Toilets & changing rooms',
  cleanliness: 'Cleanliness',
  staff: 'Staff behaviour',
  food: 'Food quality & service',
  price: 'Prices & value',
  queue: 'Waiting time & queues',
  rides: 'Rides, games & equipment not working',
  water: 'Water & pool quality',
  safety: 'Safety & injuries',
  booking: 'Tickets, booking & payment',
  parking: 'Parking & access',
  comfort: 'Seating, shade & heat',
  information: 'Signs & information',
  belongings: 'Lockers & lost items',
  other: 'Other',
} as const;
export type Theme = keyof typeof THEMES;
export const THEME_KEYS = Object.keys(THEMES) as Theme[];

const PERSONAL = /\b(phone|mobile|contact|whats ?app|e-?mail|address|d\.?o\.?b|birth|aadhaar|passport|ip|pin ?code|signature)\b|^(s\.?\s?no|sl|id|#)\b|\b(respondent|response|booking|ticket|order|transaction|bill) ?(id|no|number)\b/i;
const NAME = /\bname\b/i;
const NAME_OK = /\b(ride|outlet|shop|restaurant|property|park|location|branch|game)\b/i;
const COMMENT = /comment|feedback|suggest|complain|improve|remark|reason|experience|review|opinion|issue|problem|dislike|tell us|why/i;
const WORDS: Record<string, number> = { excellent: 5, 'very good': 5, 'very satisfied': 5, good: 4, satisfied: 4, average: 3, neutral: 3, okay: 3, ok: 3, fair: 3, poor: 2, bad: 2, dissatisfied: 2, unsatisfied: 2, 'very poor': 1, 'very bad': 1, 'very dissatisfied': 1, terrible: 1 };

export const isPersonal = (header: string) => PERSONAL.test(header) || (NAME.test(header) && !NAME_OK.test(header));

/** Remove mail addresses, links and long numbers (phones, ticket and card numbers) from free text. */
export const redact = (s: string) =>
  s
    .replace(/\S+@\S+/g, '[removed]')
    .replace(/https?:\/\/\S+|www\.\S+/gi, '[removed]')
    .replace(/\+?\d(?:[\s().-]?\d){6,}/g, '[removed]')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 600);

export type Rating = { question: string; average: number; outOf: number; answers: number };
/** A multiple-choice question: issue = "what went wrong", wish = "what would bring you back", info = who the visitor is. */
export type Choice = { question: string; kind: 'issue' | 'wish' | 'info'; answers: number; options: { label: string; count: number; none: boolean }[] };
export type Survey = { comments: string[]; wishes: string[]; ratings: Rating[]; choices: Choice[]; nps: number | null; rows: number };

const WISH = /come back|visit again|return|would make|make you|wish|would like|like to see|want(ed)? (to see|more)|should (add|have)|add|suggest|improve|recommendation for|next time|more of/i;
const ISSUE = /issue|problem|complain|dislike|liked least|least|disappoint|went wrong|faced|difficult|bad|negative|concern/i;
/** Answers that say "nothing to report". */
export const NONE = /^(no+|none|nil|nothing( (at all|to (say|add|complain)))?|n\/?a|na|not applicable|no (issues?|problems?|complaints?|comments?)( faced| at all)?|nothing much|all (good|fine)|everything (was )?(good|fine|great|perfect)|-+|\.+)$/i;
const splitMulti = (t: string) => t.split(/\s*[;,]\s*/).map((x) => x.trim()).filter(Boolean);

export function readSurvey(sheets: Sheet[]): Survey {
  const comments: string[] = [];
  const wishes: string[] = [];
  const ratings: Rating[] = [];
  const choices: Choice[] = [];
  let nps: number | null = null;
  let rows = 0;
  for (const sh of sheets) {
    const at = sh.rows.findIndex((r) => r.filter((c) => typeof c === 'string').length >= 2);
    const single = at < 0; // one column of comments
    const head = single ? (sh.rows[0] ?? []) : sh.rows[at];
    const body = sh.rows.slice(single ? 1 : at + 1);
    rows += body.length;
    for (let c = 0; c < head.length; c++) {
      const title = String(head[c] ?? '').trim();
      if (isPersonal(title) || /^time ?stamp|^date\b|submitted/i.test(title)) continue;
      const vals = body.map((r) => r[c] ?? null).filter((v): v is string | number => v !== null && v !== '');
      if (!vals.length) continue;
      const nums = vals.filter((v): v is number => typeof v === 'number');
      if (nums.length >= 5 && nums.length >= vals.length * 0.8) {
        const max = Math.max(...nums);
        if (Math.min(...nums) < 0 || max > 10 || /\b(age|visitors|people|persons|adults|children|count|year)\b/i.test(title)) continue;
        if (/\bnps\b|recommend/i.test(title) && max > 5) {
          nps = Math.round(((nums.filter((x) => x >= 9).length - nums.filter((x) => x <= 6).length) / nums.length) * 100);
        }
        ratings.push({ question: title.slice(0, 120), average: nums.reduce((a, b) => a + b, 0) / nums.length, outOf: max > 5 ? 10 : 5, answers: nums.length });
        continue;
      }
      const texts = vals.map((v) => String(v).trim()).filter(Boolean);
      const scored = texts.map((t) => WORDS[t.toLowerCase()]).filter((x) => x !== undefined);
      if (scored.length >= 5 && scored.length >= texts.length * 0.8) {
        ratings.push({ question: title.slice(0, 120), average: scored.reduce((a, b) => a + b, 0) / scored.length, outOf: 5, answers: scored.length });
        continue;
      }
      const kind: Choice['kind'] = ISSUE.test(title) ? 'issue' : WISH.test(title) ? 'wish' : 'info';
      // Multiple choice (also "tick all that apply", answers joined by commas): few different, short options.
      const opts = texts.flatMap(splitMulti);
      const counts = new Map<string, { label: string; count: number }>();
      for (const o of opts) {
        const k = o.toLowerCase();
        const e = counts.get(k) ?? { label: o.slice(0, 80), count: 0 };
        e.count++;
        counts.set(k, e);
      }
      const avgOpt = opts.reduce((a, o) => a + o.length, 0) / (opts.length || 1);
      if (texts.length >= 5 && counts.size <= Math.max(15, texts.length * 0.25) && avgOpt <= 45) {
        choices.push({
          question: title.slice(0, 160),
          kind,
          answers: texts.length,
          options: [...counts.values()].sort((a, b) => b.count - a.count).map((o) => ({ ...o, none: NONE.test(o.label) })),
        });
        continue;
      }
      // Written answers.
      const avgLen = texts.reduce((a, t) => a + t.length, 0) / (texts.length || 1);
      const distinct = new Set(texts.map((t) => t.toLowerCase())).size / (texts.length || 1);
      if (COMMENT.test(title) || WISH.test(title) ? avgLen >= 6 : avgLen >= 25 && distinct > 0.5) {
        for (const t of texts) {
          const clean = redact(t);
          if (clean.length < 4 || NONE.test(clean) || /^(yes|ok|okay|good|nice|super|fine)$/i.test(clean)) continue;
          (kind === 'wish' ? wishes : comments).push(clean);
        }
      }
    }
  }
  return { comments, wishes, ratings, choices, nps, rows };
}

// ---- plain word matching, used when AI is not available ----
const KEYS: [Theme, RegExp][] = [
  ['safety', /\b(unsafe|injur\w*|accident|hurt|bleed\w*|slipp\w*|drown\w*|harass\w*|lifeguard|danger\w*)\b/i],
  ['toilets', /\b(toilet|washroom|rest ?room|bathroom|changing room|dress change)s?\b/i],
  ['water', /\b(water (is|was|quality)|dirty water|pool|chlorine)\b/i],
  ['cleanliness', /\b(dirty|unclean|clean\w*|hygien\w*|garbage|smell\w*|stink\w*|mosquito\w*)\b/i],
  ['staff', /\b(staff|rude|behaviou?r|employee|security|guard|manager)s?\b/i],
  ['food', /\b(food|restaurant|canteen|taste\w*|stale|meal|snack)s?\b/i],
  ['price', /\b(pric\w*|costly|expensive|overpriced|rates?|value for money|waste of money|package\w*|offers?|discount\w*)\b/i],
  ['queue', /\b(queue|waiting|wait|crowd\w*|long line)s?\b/i],
  ['rides', /\b(not working|under maintenance|closed|rides?|games?|equipment|machines?|vr|headsets?|lanes?|attractions?)\b/i],
  ['booking', /\b(ticket|booking|refund|payment|billing|bill|website|online|qr|card)s?\b/i],
  ['parking', /\b(parking|traffic|entrance|wheelchair)\b/i],
  ['comfort', /\b(shade|seating|sit|hot|heat|bench)\b/i],
  ['belongings', /\b(locker|lost|stolen|theft)s?\b/i],
  ['information', /\b(sign ?board|direction|information|announcement)s?\b/i],
];
const NEG = /\b(not|no|never|bad|poor|worst|terrible|rude|dirty|unclean|unsafe|stale|slow|long|costly|expensive|overpriced|broken|closed|waste|disappoint\w*|horrible|improve|lack|stink\w*|smell\w*|injur\w*|harass\w*|stolen|lost|problem|complain\w*|delay\w*|crowded|refund|hurt)\b/i;
const SERIOUS = /\b(injur\w*|accident|bleed\w*|drown\w*|harass\w*|assault\w*|molest\w*|stolen|theft|fracture\w*|electric shock|food poison\w*)\b/i;

export type Tagged = { themes: { theme: Theme; negative: boolean }[]; serious: boolean };

export function tagByWords(text: string): Tagged {
  const negative = NEG.test(text);
  const hits = KEYS.filter(([, re]) => re.test(text)).slice(0, 3).map(([theme]) => ({ theme, negative }));
  return { themes: hits.length ? hits : negative ? [{ theme: 'other', negative }] : [], serious: SERIOUS.test(text) };
}
