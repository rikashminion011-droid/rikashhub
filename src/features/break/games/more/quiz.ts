import { shuffle } from "../logic";

/** Quick-answer games: a question and a few answers, as many as you can in a minute. Only the questions differ from game to game. */

type Random = () => number;
export interface Question {
  /** Shown large. */
  ask: string;
  /** What to do, above it. */
  hint?: string;
  /** Text colour of the question (Colour words). */
  color?: string;
  choices: string[];
  /** Which of `choices` is right. */
  right: number;
}
export type Maker = (level: number, random: Random) => Question;

const int = (r: Random, from: number, to: number) => from + Math.floor(r() * (to - from + 1));
const one = <T,>(list: readonly T[], r: Random): T => list[Math.min(list.length - 1, Math.floor(r() * list.length))]!;

/** Puts the right answer among the others, in any order and without repeats. */
function q(r: Random, ask: string, answer: string, others: readonly string[], more: Partial<Question> = {}): Question {
  const wrong = [...new Set(others)].filter((o) => o !== answer).slice(0, 3);
  const choices = shuffle([answer, ...wrong], r);
  return { ask, choices, right: choices.indexOf(answer), ...more };
}
/** A number with three near misses. */
function num(r: Random, ask: string, answer: number, more: Partial<Question> & { unit?: string; step?: number } = {}): Question {
  const { unit = "", step = 1, ...rest } = more;
  const near = shuffle([1, 2, 3, 5, 10, -1, -2, -3, -5, -10].map((d) => answer + d * step).filter((n) => n >= 0), r);
  return q(r, ask, `${answer}${unit}`, near.map((n) => `${n}${unit}`), rest);
}
/** Two fixed answers that stay in their places, so a thumb can wait on each. */
const two = (ask: string, first: string, second: string, isFirst: boolean, more: Partial<Question> = {}): Question => ({ ask, choices: [first, second], right: isFirst ? 0 : 1, ...more });
/** Facts: "Japan" goes with "Tokyo". The wrong answers come from the other facts. */
const facts =
  (pairs: readonly (readonly [string, string])[], hint: string): Maker =>
  (_, r) => {
    const [a, b] = one(pairs, r);
    return q(r, a, b, shuffle(pairs.map((p) => p[1]), r), { hint });
  };
const table = (text: string) => text.split("|").map((p) => p.split("=") as [string, string]);

const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const COLORS: [string, string][] = [["Red", "#dc2626"], ["Blue", "#2563eb"], ["Green", "#16a34a"], ["Orange", "#ea580c"], ["Purple", "#9333ea"], ["Pink", "#db2777"]];
const WORD_LIST = "garden,planet,window,bridge,silver,monkey,pencil,castle,forest,butter,winter,candle,rocket,button,market,island,guitar,orange,turtle,school,doctor,family,basket,camera,dragon,engine,flower,hammer,jacket,kitten,ladder,mirror,needle,parrot,rabbit,saddle,temple,violin,wallet,yellow".split(",");
const GROUPS: Record<string, string> = { Animal: "Tiger,Rabbit,Horse,Camel,Goat,Otter,Zebra", Fruit: "Mango,Papaya,Guava,Grapes,Banana,Lychee,Plum", Tool: "Hammer,Saw,Drill,Pliers,Spanner,Chisel", Clothing: "Shirt,Scarf,Socks,Jacket,Saree,Glove", Vehicle: "Bus,Scooter,Tractor,Ferry,Tram,Lorry" };
const ICONS = ["🍎", "🍊", "🍋", "🍇", "🍓", "🥕", "🌽", "🍩", "⚽", "🎈", "🐟", "🦋", "🌻", "🌙", "⭐", "🔔"];
const TWINS = [["😀", "😃"], ["🌕", "🌝"], ["🐶", "🐕"], ["🍎", "🍅"], ["🔵", "🟣"], ["🌲", "🌳"], ["🐭", "🐹"], ["🕐", "🕑"], ["🔒", "🔓"], ["📕", "📙"]] as const;

export function roman(n: number): string {
  let out = "";
  for (const [v, s] of [[100, "C"], [90, "XC"], [50, "L"], [40, "XL"], [10, "X"], [9, "IX"], [5, "V"], [4, "IV"], [1, "I"]] as const) while (n >= v) [out, n] = [out + s, n - v];
  return out;
}
export function numberWords(n: number): string {
  const small = "zero,one,two,three,four,five,six,seven,eight,nine,ten,eleven,twelve,thirteen,fourteen,fifteen,sixteen,seventeen,eighteen,nineteen".split(",");
  const tens = ",,twenty,thirty,forty,fifty,sixty,seventy,eighty,ninety".split(",");
  if (n < 20) return small[n]!;
  if (n < 100) return tens[Math.floor(n / 10)]! + (n % 10 ? `-${small[n % 10]}` : "");
  return `${small[Math.floor(n / 100)]} hundred${n % 100 ? ` and ${numberWords(n % 100)}` : ""}`;
}
export const isPrime = (n: number) => n > 1 && Array.from({ length: Math.floor(Math.sqrt(n)) }, (_, i) => i + 1).every((d) => d === 1 || n % d !== 0);
const clockText = (m: number) => `${Math.floor((((m % 720) + 720) % 720) / 60) || 12}:${String(((m % 60) + 60) % 60).padStart(2, "0")}`;

export const QUIZZES = {
  add: (l, r) => {
    const [a, b] = [int(r, 2, 20 + l * 20), int(r, 2, 20 + l * 20)];
    return num(r, `${a} + ${b}`, a + b);
  },
  subtract: (l, r) => {
    const [a, b] = [int(r, 1, 15 + l * 15), int(r, 1, 15 + l * 15)];
    return num(r, `${a + b} − ${a}`, b);
  },
  times: (l, r) => {
    const [a, b] = [int(r, 2, 9 + l), int(r, 2, 9 + l)];
    return num(r, `${a} × ${b}`, a * b);
  },
  divide: (l, r) => {
    const [a, b] = [int(r, 2, 9 + l), int(r, 2, 9 + l)];
    return num(r, `${a * b} ÷ ${a}`, b);
  },
  missing: (l, r) => {
    const [a, b] = [int(r, 2, 15 + l * 10), int(r, 2, 15 + l * 10)];
    return num(r, `${a} + ? = ${a + b}`, b, { hint: "What is missing?" });
  },
  truesum: (l, r) => {
    const [a, b, ok] = [int(r, 2, 15 + l * 10), int(r, 2, 15 + l * 10), r() < 0.5];
    return two(`${a} + ${b} = ${a + b + (ok ? 0 : one([-10, -2, -1, 1, 2, 10], r))}`, "True", "False", ok);
  },
  bigger: (l, r) => {
    for (;;) {
      const [a, b, c, d] = [int(r, 2, 9 + l), int(r, 2, 9), int(r, 2, 9 + l), int(r, 2, 9)];
      if (a * b !== c * d) return two("Which is bigger?", `${a} × ${b}`, `${c} × ${d}`, a * b > c * d);
    }
  },
  sequence: (l, r) => {
    const [a, d, kind] = [int(r, 1, 12), int(r, 2, 4 + l), int(r, 0, 2)];
    const s = Array.from({ length: 5 }, (_, i) => (kind === 0 ? a + d * i : kind === 1 ? Math.min(a, 4) * 2 ** i : a + (d * i * (i + 1)) / 2));
    return num(r, `${s.slice(0, 4).join(", ")}, ?`, s[4]!, { hint: "What comes next?" });
  },
  oddeven: (l, r) => {
    const n = int(r, 10, 10 ** (3 + Math.min(4, l)));
    return two(String(n), "Odd", "Even", n % 2 === 1);
  },
  percent: (l, r) => {
    const [p, n] = [one(l < 2 ? [10, 25, 50] : [5, 10, 15, 20, 25, 50, 75], r), int(r, 1, 10 + l * 4) * 20];
    return num(r, `${p}% of ${n}`, (p * n) / 100);
  },
  square: (l, r) => {
    const n = int(r, 2, 12 + l * 2);
    return num(r, `${n}²`, n * n);
  },
  change: (l, r) => {
    const paid = one([100, 200, 500], r);
    const cost = int(r, 11, paid - 1);
    return num(r, `₹${cost} from ₹${paid}`, paid - cost, { hint: "How much comes back?" });
  },
  clock: (l, r) => {
    const [t, d] = [int(r, 0, 143) * 5, int(r, 2, 10 + l * 3) * 5];
    return q(r, `${clockText(t)} + ${d} min`, clockText(t + d), shuffle([5, 10, -5, -10, 60, -60], r).map((x) => clockText(t + d + x)));
  },
  stroop: (_, r) => {
    const [word, ink] = [one(COLORS, r), one(COLORS, r)];
    return q(r, word[0], ink[0], shuffle([word[0], ...COLORS.map((c) => c[0])], r), { hint: "Tap the colour of the letters, not the word", color: ink[1] });
  },
  oddout: (_, r) => {
    const [a, b] = one(TWINS, r);
    const right = int(r, 0, 8);
    return { ask: "Which one is different?", choices: Array.from({ length: 9 }, (_, i) => (i === right ? b : a)), right };
  },
  count: (l, r) => {
    const [icon, other] = shuffle(ICONS, r);
    const n = int(r, 3, 8 + l);
    return num(r, shuffle([...Array<string>(n).fill(icon!), ...Array<string>(int(r, 2, 6 + l)).fill(other!)], r).join(" "), n, { hint: `How many ${icon}?` });
  },
  opposite: (_, r) => {
    const arrows = ["⬆️", "⬇️", "⬅️", "➡️"];
    const i = int(r, 0, 3);
    return { ask: arrows[i]!, hint: "Tap the opposite way", choices: arrows, right: i ^ 1 };
  },
  capitals: facts(table("Japan=Tokyo|France=Paris|Egypt=Cairo|Kenya=Nairobi|Canada=Ottawa|Brazil=Brasília|Nepal=Kathmandu|Sri Lanka=Colombo (Kotte)|Thailand=Bangkok|Germany=Berlin|Italy=Rome|Spain=Madrid|Australia=Canberra|China=Beijing|Russia=Moscow|Norway=Oslo|Greece=Athens|Turkey=Ankara|Peru=Lima|Cuba=Havana|Vietnam=Hanoi|Indonesia=Jakarta|Argentina=Buenos Aires|Portugal=Lisbon|Bhutan=Thimphu|Iran=Tehran"), "What is the capital?"),
  states: facts(table("Tamil Nadu=Chennai|Kerala=Thiruvananthapuram|Karnataka=Bengaluru|Telangana=Hyderabad|Maharashtra=Mumbai|Gujarat=Gandhinagar|Rajasthan=Jaipur|Goa=Panaji|Odisha=Bhubaneswar|Bihar=Patna|Assam=Dispur|West Bengal=Kolkata|Uttar Pradesh=Lucknow|Madhya Pradesh=Bhopal|Jharkhand=Ranchi|Chhattisgarh=Raipur|Sikkim=Gangtok|Manipur=Imphal|Meghalaya=Shillong|Mizoram=Aizawl|Nagaland=Kohima|Tripura=Agartala"), "What is this state's capital?"),
  continent: (_, r) => {
    const [a, b] = one(table("Japan=Asia|India=Asia|Nepal=Asia|Oman=Asia|France=Europe|Poland=Europe|Sweden=Europe|Kenya=Africa|Ghana=Africa|Morocco=Africa|Peru=South America|Chile=South America|Brazil=South America|Canada=North America|Mexico=North America|Cuba=North America"), r);
    return q(r, a, b, shuffle(["Asia", "Europe", "Africa", "South America", "North America"], r), { hint: "Which continent?" });
  },
  antonyms: facts(table("ancient=modern|brave=cowardly|expand=shrink|generous=selfish|rough=smooth|accept=refuse|shallow=deep|victory=defeat|scarce=plentiful|arrive=depart|humble=proud|noisy=silent|rigid=flexible|temporary=permanent|guilty=innocent|increase=decrease"), "Which word is the opposite?"),
  synonyms: facts(table("happy=glad|angry=furious|begin=commence|rich=wealthy|quick=rapid|brave=courageous|silent=quiet|huge=enormous|smart=clever|tired=weary|odd=strange|help=assist|buy=purchase|empty=vacant|choose=select|wet=damp"), "Which word means the same?"),
  unscramble: (_, r) => {
    const [word, ...rest] = shuffle(WORD_LIST, r);
    let mixed = word!;
    while (mixed === word) mixed = shuffle([...word!], r).join("");
    return q(r, mixed.toUpperCase(), word!, rest, { hint: "Which word is this?" });
  },
  letter: (_, r) => {
    const word = one(WORD_LIST, r);
    const at = int(r, 1, word.length - 1);
    // A letter that makes another word on the list would also be right, so it is never offered.
    const others = shuffle([..."aeioubcdglmnprst"], r).filter((c) => !WORD_LIST.includes(word.slice(0, at) + c + word.slice(at + 1)));
    return q(r, `${word.slice(0, at)}_${word.slice(at + 1)}`, word[at]!, others, { hint: "Which letter is missing?" });
  },
  spelling: (_, r) => {
    const sets = ["necessary,neccessary,necesary,neccesary", "separate,seperate,separete,seprate", "definitely,definately,definitly,defenitely", "receive,recieve,receeve,receve", "tomorrow,tommorow,tomorow,tommorrow", "beautiful,beutiful,beautifull,beatiful", "government,goverment,governmant,govenment", "accommodate,accomodate,acommodate,accomadate", "embarrass,embarass,embaras,embarras", "rhythm,rythm,rhythem,rythym", "restaurant,restaraunt,restuarant,resturant", "calendar,calender,calandar,calander", "believe,beleive,belive,beleeve", "occurred,occured,ocurred,occureed"];
    const [ok, ...bad] = one(sets, r).split(",");
    return q(r, "Which is spelled right?", ok!, bad);
  },
  rhyme: facts(table("cat=hat|moon=spoon|light=kite|chair=bear|tree=key|cake=lake|sun=run|house=mouse|ring=king|boat=goat|four=door|nose=rose|ball=tall|bed=red|fish=dish|duck=truck"), "Which word rhymes?"),
  alphabet: (_, r) => {
    const words = shuffle(WORD_LIST, r).slice(0, 4);
    return q(r, "Which comes first in a dictionary?", [...words].sort()[0]!, words);
  },
  roman: (l, r) => {
    const n = int(r, 1, 20 + l * 15);
    return num(r, roman(n), n, { hint: "Which number is this?" });
  },
  binary: (l, r) => {
    const n = int(r, 1, 7 + l * 8);
    return num(r, n.toString(2), n, { hint: "Places are worth 1, 2, 4, 8…" });
  },
  prime: (l, r) => {
    const n = int(r, 2, 30 + l * 15);
    return two(String(n), "Prime", "Not prime", isPrime(n));
  },
  fraction: (_, r) => {
    for (;;) {
      const [b, d] = [int(r, 2, 9), int(r, 2, 9)];
      const [a, c] = [int(r, 1, b - 1 || 1), int(r, 1, d - 1 || 1)];
      if (a * d !== c * b) return two("Which is bigger?", `${a}/${b}`, `${c}/${d}`, a * d > c * b);
    }
  },
  estimate: (_, r) => {
    const [a, b] = [int(r, 2, 9) * 10, int(r, 2, 9) * 10];
    const near = a * b;
    return q(r, `${a + one([-1, 1], r)} × ${b + one([-1, 1], r)}`, `about ${near}`, [`about ${near * 2}`, `about ${near / 2}`, `about ${near * 10}`], { hint: "Roughly how much?" });
  },
  weekday: (l, r) => {
    const [d, n] = [int(r, 0, 6), int(r, 2, 8 + l * 4)];
    return q(r, `${DAYS[d]} + ${n} days`, DAYS[(d + n) % 7]!, shuffle(DAYS, r));
  },
  months: (_, r) => {
    const m = int(r, 0, 11);
    const after = r() < 0.5;
    return q(r, `${after ? "Two months after" : "Two months before"} ${MONTHS[m]}`, MONTHS[(m + (after ? 2 : 10)) % 12]!, shuffle(MONTHS, r));
  },
  babies: facts(table("Dog=Puppy|Cat=Kitten|Cow=Calf|Horse=Foal|Sheep=Lamb|Goat=Kid|Lion=Cub|Duck=Duckling|Frog=Tadpole|Kangaroo=Joey|Swan=Cygnet|Owl=Owlet"), "What is its baby called?"),
  elements: facts(table("Gold=Au|Silver=Ag|Iron=Fe|Sodium=Na|Potassium=K|Copper=Cu|Lead=Pb|Tin=Sn|Mercury=Hg|Oxygen=O|Carbon=C|Helium=He|Calcium=Ca|Zinc=Zn|Neon=Ne"), "What is its symbol?"),
  planets: (_, r) => {
    const names = ["Mercury", "Venus", "Earth", "Mars", "Jupiter", "Saturn", "Uranus", "Neptune"];
    const i = int(r, 0, 6);
    return q(r, `After ${names[i]}`, names[i + 1]!, shuffle(names.filter((_, j) => j !== i), r), { hint: "Going away from the Sun, which is next?" });
  },
  numberwords: (l, r) => {
    const n = int(r, 11, 99 + l * 180);
    return num(r, numberWords(Math.min(999, n)), Math.min(999, n), { step: l > 1 ? 10 : 1 });
  },
  analogy: facts(table("Bird : nest, bee : ?=hive|Hand : glove, foot : ?=sock|Day : sun, night : ?=moon|Fish : swim, bird : ?=fly|Pen : write, knife : ?=cut|Doctor : hospital, teacher : ?=school|Hot : cold, up : ?=down|Eye : see, ear : ?=hear|Car : road, train : ?=track|Cow : milk, hen : ?=egg|King : queen, uncle : ?=aunt|Finger : hand, toe : ?=foot"), "Which word fits?"),
  sorting: (_, r) => {
    const names = Object.keys(GROUPS);
    const g = one(names, r);
    return q(r, one(GROUPS[g]!.split(","), r), g, shuffle(names, r), { hint: "What kind of thing is it?" });
  },
  units: (_, r) => {
    const [from, to, by] = one([["km", "m", 1000], ["m", "cm", 100], ["kg", "g", 1000], ["litres", "ml", 1000], ["hours", "minutes", 60], ["days", "hours", 24], ["dozen", "pieces", 12], ["weeks", "days", 7]] as const, r);
    const n = int(r, 2, 9);
    return q(r, `${n} ${from}`, `${n * by} ${to}`, [`${(n + 1) * by} ${to}`, `${n * by * 10} ${to}`, `${(n - 1) * by} ${to}`]);
  },
  sides: facts(table("Triangle=3|Square=4|Pentagon=5|Hexagon=6|Heptagon=7|Octagon=8|Nonagon=9|Decagon=10"), "How many sides?"),
  doubles: (l, r) => {
    const n = int(r, 6, 30 + l * 20);
    return r() < 0.5 ? num(r, `Double ${n}`, n * 2) : num(r, `Half of ${n * 2}`, n);
  },
  tamil: facts(table("நீர்=Water|மரம்=Tree|வானம்=Sky|நெருப்பு=Fire|மலை=Mountain|நிலா=Moon|பூ=Flower|பறவை=Bird|கடல்=Sea|வீடு=House|புத்தகம்=Book|நண்பன்=Friend|மழை=Rain|காற்று=Wind|கல்=Stone|சாலை=Road"), "What does this mean?"),
  english: facts(table("Water=நீர்|Tree=மரம்|Sky=வானம்|Fire=நெருப்பு|Mountain=மலை|Moon=நிலா|Flower=பூ|Bird=பறவை|Sea=கடல்|House=வீடு|Book=புத்தகம்|Rain=மழை|Wind=காற்று|Road=சாலை"), "What is it in Tamil?"),
  mixing: facts(table("Red + Yellow=Orange|Blue + Yellow=Green|Red + Blue=Purple|Red + White=Pink|Black + White=Grey"), "Which colour do the paints make?"),
  sign: (_, r) => {
    for (;;) {
      const [a, b] = [int(r, 2, 12), int(r, 2, 9)];
      const s = one(["+", "−", "×"], r);
      const of = (x: string) => (x === "+" ? a + b : x === "−" ? a - b : a * b);
      const choices = ["+", "−", "×"];
      if (of(s) >= 0 && choices.every((x) => x === s || of(x) !== of(s))) return { ask: `${a} ? ${b} = ${of(s)}`, hint: "Which sign?", choices, right: choices.indexOf(s) };
    }
  },
  heavier: (_, r) => {
    const order = ["Ant", "Mouse", "Rabbit", "Goat", "Lion", "Horse", "Rhino", "Elephant", "Blue whale"];
    const [a, b] = shuffle(order, r);
    return two("Which is heavier?", a!, b!, order.indexOf(a!) > order.indexOf(b!));
  },
} satisfies Record<string, Maker>;
export type QuizId = keyof typeof QUIZZES;
