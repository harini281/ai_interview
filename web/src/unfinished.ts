// Words that people say just before they continue, so the sentence is probably not finished.
const ALWAYS = new Set("and but so because or if when while then the a an my your our their um uh uhm hmm".split(" "));
// These can also end a complete sentence, as in "That is what I worked on."
const WITHOUT_FULL_STOP = new Set("to for with of in on at from about that which who is are was were have has i we like".split(" "));

export function soundsUnfinished(text: string): boolean {
  const clean = text.trim();
  if (/(\.\.\.|\u2026|,|-)$/.test(clean)) return true;
  const last = clean.toLowerCase().match(/[a-z']+(?=[^a-z']*$)/)?.[0] ?? "";
  return ALWAYS.has(last) || (WITHOUT_FULL_STOP.has(last) && !/[.!?]$/.test(clean));
}
