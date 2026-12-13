/**
 * Rewrites a casually worded question into the plain English words the free assistant's reader looks for, so that the
 * same question asked another way gets the same answer. It handles:
 * - Tamil words, in Tamil letters or English letters ("intha maasam evlo selavu", "இந்த மாசம் கடன் எவ்வளவு"),
 * - English words written in Tamil letters, as voice typing gives them ("டெப்த் மேனேஜ்மெண்ட்" → "debt management"),
 * - other ways of saying the same thing ("loan", "pending", "how much money do I have"),
 * - small spelling mistakes ("expence", "transction", "dept").
 * Nothing here looks anything up; it only changes words.
 */

/** Tamil-letter spellings, matched anywhere in a word (Tamil endings such as -ோட, -ுல, -ுக்கு are left behind and ignored). Longest first within a group. */
const TAMIL: [RegExp, string][] = [
  [/நேற்று இரவு|நேத்து ராத்திரி|நேத்து நைட்/g, " last night "],
  [/மேனேஜ்மெண்ட்|மேனேஜ்மென்ட்|மேனேஜ்மன்ட்/g, " management "],
  [/டெப்ட்ஸ்|டெப்ட்|டெப்த்|டெப்ட்டு|டெட்ஸ்/g, " debt "],
  [/கடன்[^\s]*/g, " debt "],
  [/மந்த்லி|மன்த்லி/g, " monthly "],
  [/மந்த்|மன்த்|மந்தோட|மந்துல|மந்தில|மந்துக்கு/g, " month "],
  [/மாச[ம்த][^\s]*|மாத[ம்த][^\s]*/g, " month "],
  [/வார[ம்த][^\s]*|வீக்/g, " week "],
  [/வருஷ[ம்த][^\s]*|வருட[ம்த][^\s]*|இயர்/g, " year "],
  [/இந்த|திஸ்/g, " this "],
  [/போன|கடந்த|லாஸ்ட்/g, " last "],
  [/அடுத்த|நெக்ஸ்ட்/g, " next "],
  [/இன்னைக்கு|இன்றைக்கு|இன்று|டுடே/g, " today "],
  [/நேத்து|நேற்று|எஸ்டர்டே/g, " yesterday "],
  [/நாளைக்கு|நாளை/g, " tomorrow "],
  [/எவ்வளவு|எவ்வளோ|எவ்ளோ|எவ்லோ|எவ்வளவோ/g, " how much "],
  [/எத்தனை/g, " how many "],
  [/செலவழி[^\s]*|செலவு[^\s]*|ஸ்பெண்ட்[^\s]*|ஸ்பென்ட்[^\s]*|எக்ஸ்பென்ஸ்[^\s]*/g, " spent "],
  [/பாக்கி|மீதி|ரிமைனிங்/g, " remaining "],
  [/கொடுக்கணும்|கொடுக்கனும்|தரணும்|தரனும்|தர வேண்டிய[^\s]*|கொடுக்க வேண்டிய[^\s]*/g, " owe "],
  [/கட்டணும்|கட்டனும்|கட்ட வேண்டிய[^\s]*/g, " due "],
  [/டியூ|டியு|நிலுவை/g, " due "],
  [/சம்பளம்|சாலரி/g, " salary "],
  [/வருமானம்|வரவு|இன்கம்/g, " income "],
  [/சாப்பாட்டு[^\s]*|சாப்பாடு|சாப்பிட்ட[^\s]*|ஃபுட்|புட்/g, " food "],
  [/தூக்கம்|தூங்கின[^\s]*|தூங்கு[^\s]*|ஸ்லீப்/g, " sleep "],
  [/ஷாப்பிங்|பர்சேஸ்[^\s]*|வாங்கின[^\s]*/g, " shopping "],
  [/சேவிங்ஸ்|சேமிப்பு[^\s]*/g, " savings "],
  [/கோல்ஸ்|கோல்|இலக்கு/g, " goal "],
  [/பேலன்ஸ்|இருப்பு/g, " balance "],
  [/பேங்க்|வங்கி/g, " bank "],
  [/அக்கவுண்ட்[^\s]*|அக்கௌண்ட்[^\s]*/g, " account "],
  [/அன்பில்டு|அன்பில்ட்/g, " unbilled "],
  [/கிரெடிட்|கிரடிட்/g, " credit "],
  [/டெபிட்/g, " debit "],
  [/கார்டு|கார்ட்/g, " card "],
  [/ஸ்டேட்மெண்ட்|ஸ்டேட்மென்ட்/g, " statement "],
  [/லிமிட்/g, " limit "],
  [/ட்ரான்ஸாக்ஷன்[^\s]*|டிரான்சாக்ஷன்[^\s]*|ட்ரான்சாக்ஷன்[^\s]*|பரிவர்த்தனை[^\s]*/g, " transactions "],
  [/பேமெண்ட்[^\s]*|பேமென்ட்[^\s]*/g, " payments "],
  [/பில்ஸ்|பில்/g, " bills "],
  [/ரிப்போர்ட்|அறிக்கை/g, " report "],
  [/எக்செல்|எக்ஸல்/g, " excel "],
  [/டோட்டல்|மொத்த[ம்]?/g, " total "],
  [/அமௌண்ட்|அமவுண்ட்|தொகை/g, " amount "],
  [/கேட்டகரி[^\s]*|கேட்டகிரி[^\s]*/g, " category "],
  [/ரிமைண்டர்[^\s]*/g, " reminders "],
  [/டாஸ்க்[^\s]*/g, " tasks "],
  [/ஹேபிட்[^\s]*/g, " habits "],
  [/பணம்|காசு|மணி/g, " money "],
  [/யாரு|யார்/g, " who "],
  [/எனக்கு/g, " me "],
  [/என்ன/g, " what "],
];

/** Tamil and casual words in English letters, and other ways of saying the same thing. Applied in order. */
const WORDS: [RegExp, string][] = [
  // Periods
  [/\b(nethu|netru|nettu) (night|raathiri|rathiri|iravu|nite)\b/g, "last night"],
  [/\b(inniki|inniku|innaiku|innaikku|innaiki|indru|ennaiku)\b/g, "today"],
  [/\b(nethu|netru|nettu|nethiki)\b/g, "yesterday"],
  [/\b(naalai|nalaiku|naalaikku|naalaiku)\b/g, "tomorrow"],
  [/\b(intha|indha|inda|inthe|indhe)\b/g, "this"],
  [/\b(pona|ponna|poana|pongna|kadantha|kadandha)\b/g, "last"],
  [/\b(adutha|aduththa)\b/g, "next"],
  [/\b(maa?sa(m|tho?da|thu\w*|thil|thula|thukku)?|monthu|month(oda|ukku|ula|la|u))\b/g, "month"],
  [/\b(vaa?ra(m|tho?da|thu\w*))\b/g, "week"],
  [/\b(varu?sha(m|tho?da|thu\w*)|varudam|varsham)\b/g, "year"],
  [/\b(mtd|month till date|month to date|month till now|so far this month)\b/g, "this month"],
  [/\b(full|whole|entire) month\b/g, "this month"],
  // Questions
  [/\b(evlo|evlavu|evvalavu|evalavu|evalo|yevlo|yevvalavu|ewlo|evvlo|evloo|evlov|evalow)\b/g, "how much"],
  [/\b(ethana|ethanai|ethtana|ethanaiyo)\b/g, "how many"],
  [/\b(yaar|yaaru|yaru)\b/g, "who"],
  [/\b(enakku|enaku)\b/g, "me"],
  [/\b(enna|yenna)\b/g, "what"],
  [/\b(ennoda|ennudaiya|en)\b/g, "my"],
  [/\b(irukku|irukkuthu|irukudhu|iruku|irukka|irukkaa|irukkiradhu)\b/g, "is"],
  [/\b(sollu|sollunga|solu|kaattu|kaatu|kaminga|kaami)\b/g, "show"],
  // Money words
  [/\b(selavu|selavam|selavachu|selavaachu|selavu ?pann\w*|selavazhi\w*|kharcha|kharch|kharche)\b/g, "spent"],
  [/\b(kadan|kadhan|kadanu|kadana|kadankal)\b/g, "debt"],
  [/\b(dept|depts|dbt|depth|debth|detb|debet|debtz|debt's)\b/g, "debt"],
  [/\bloans?\b/g, "debt"],
  [/\b(baaki|baki|bakki|meethi|meedhi|mithi)\b/g, "remaining"],
  [/\b(outstanding|pending|balance amount|yet to (get|receive|come))\b/g, "remaining"],
  [/\b(kudukkanum|kodukkanum|kudukanum|kodukanum|tharanum|thara ?venum|tharavendi\w*|kudukka ?venum|kodukka ?venum)\b/g, "owe"],
  [/\b(receivables?|to get back|get back|pay me back|paid me back|give back|gave back|owed to me|has to give( me)?|have to give me|needs? to give me|should give me|to give me|lent to)\b/g, "owe"],
  [/\b(kattanum|katta ?venum|kattavendi\w*|pay ?pannanum|have to pay|need to pay|to be paid|payable|pay this month)\b/g, "due"],
  [/\b(sambalam|sampalam|paycheck|pay ?cheque|stipend)\b/g, "salary"],
  [/\b(vandhuch?aa?|vanthuch?aa?|vandhutha|vanthutha|vandhuruk\w*|vanthuruk\w*|credit aach\w*|credit aagi\w*)\b/g, "did i receive"],
  [/\b(varavu|varumanam|came in|come in|got in|inflow|incoming|got paid|received money|money received)\b/g, "income"],
  [/\b(went out|gone out|outflow|outgoing|burned|burnt|blew|wasted|expenditures?|expences?|expnses?|xpenses?)\b/g, "spent"],
  [/\b(panam|kaasu|kasu|duddu|paisa)\b/g, "money"],
  [/\b(how much money (do i have|i have|is there|is left|left)|money (in|left in) (my )?(banks?|accounts?)|money in hand|my money)\b/g, "bank balances"],
  [/\b(sem+ippu|semipu)\b/g, "savings"],
  [/\b(saapadu|sapadu|saapaadu|sappadu|saapaatu\w*|saptu|saapten|sapten|saappadu)\b/g, "food"],
  [/\b(ate|eaten|eat out|eating out|restaurant|restaurants|canteen|mess bill)\b/g, "food"],
  [/\b(thookam|thukkam|thookkam|thoongu\w*|thungu\w*|thoongi\w*)\b/g, "sleep"],
  [/\b(vaanguna|vaanginen|vaangunathu|vanginathu|vangunen|vaangi|vaangunen)\b/g, "bought"],
  [/\b(credit ?card|creditcard|cc|card bill|card bills|card dues?|pay ?later)s?\b/g, "credit card"],
  [/\b(transac?tions?|tranx|txns?|trxns?|trans)\b/g, "transactions"],
  // Tamil particles and fillers left on English words ("bank la", "month ku", "debt ah")
  [/\b(la|le|ku|kku|ukku|oda|ah|aa|da|ya|than|dhan|thaan|dhaan|nga|pa|ma|bro|sir|please|pls|plz|kindly)\b/g, " "],
];

/** Words the reader knows, for fixing small spelling mistakes. */
const VOCAB = [
  "spend", "spent", "spending", "expense", "expenses", "money", "income", "salary", "received", "credited", "debited", "category", "categories",
  "transactions", "transaction", "payment", "payments", "history", "balance", "balances", "account", "accounts", "debt", "debts", "remaining",
  "monthly", "due", "dues", "bills", "statement", "unbilled", "credit", "debit", "limit", "portal", "shopping", "purchase", "purchases",
  "bought", "food", "breakfast", "lunch", "dinner", "tiffin", "snacks", "sleep", "slept", "savings", "goals", "goal", "milestones", "reminders",
  "reminder", "habits", "tasks", "report", "excel", "average", "biggest", "highest", "largest", "yesterday", "today", "tomorrow", "month",
  "week", "year", "last", "this", "previous", "total", "amount", "management", "people", "person", "owe", "owes", "owed", "summary", "overview",
];
const KNOWN = new Set(VOCAB);
/** Everyday words that are a letter away from a known word and must not be "fixed" (send → spend, good → food). */
const COMMON = new Set([
  "send", "sent", "rent", "spell", "speed", "spending", "sleepy", "steep", "sheep", "sweep", "money", "honey", "monkey", "mouth", "month",
  "where", "there", "these", "those", "three", "which", "while", "about", "would", "could", "should", "other", "others", "after", "under",
  "items", "itemss", "lunchs", "dinners", "boughts", "years", "weeks", "months", "dated", "dates", "order", "orders", "ordered", "shops",
  "shoes", "shirt", "shirts", "total", "hotel", "hotels", "ticket", "tickets", "petrol", "diesel", "grocery", "groceries", "medical",
  "credits", "debits", "dueing", "limits", "goals", "habit", "task", "today's", "bill", "bills", "biller", "bank", "banks", "spends",
]);

function distance(a: string, b: string, max: number): number {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  const prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  const prev2: number[] = new Array(b.length + 1).fill(0);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    let best = i;
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let v = Math.min(prev[j]! + 1, row[j - 1]! + 1, prev[j - 1]! + cost);
      // A swap of two letters next to each other ("tarnsaction") counts as one mistake.
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) v = Math.min(v, prev2[j - 2]! + 1);
      row.push(v);
      best = Math.min(best, v);
    }
    if (best > max) return max + 1;
    prev2.splice(0, prev2.length, ...prev);
    prev.splice(0, prev.length, ...row);
  }
  return prev[b.length]!;
}

/** "expence" → "expense", "transction" → "transaction". Only words of 5 letters or more, and only when one known word is clearly closest. */
export function fixSpelling(word: string): string {
  if (word.length < 5 || !/^[a-z]+$/.test(word) || KNOWN.has(word) || COMMON.has(word)) return word;
  const max = word.length >= 8 ? 2 : 1;
  let best: string | null = null;
  let bestD = max + 1;
  let tie = false;
  for (const v of VOCAB) {
    if (v.length < 4) continue;
    const d = distance(word, v, max);
    if (d < bestD) {
      best = v;
      bestD = d;
      tie = false;
    } else if (d === bestD && best !== v) tie = true;
  }
  return best && bestD <= max && !tie ? best : word;
}

/** The question in lower case, in the plain words the reader matches. */
export function normalize(text: string): string {
  let t = text
    .normalize("NFC")
    .toLowerCase()
    .replace(/[’‘`]/g, "'")
    .replace(/\s+/g, " ");
  for (const [re, to] of TAMIL) t = t.replace(re, to);
  t = t.replace(/\s+/g, " ").trim();
  t = t
    .split(" ")
    .map((w) => {
      const m = /^([a-z]+)([^a-z]*)$/.exec(w);
      return m ? fixSpelling(m[1]!) + m[2]! : w;
    })
    .join(" ");
  for (const [re, to] of WORDS) t = t.replace(re, to);
  return t.replace(/\s+/g, " ").trim();
}
