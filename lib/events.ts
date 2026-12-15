export const eventCategories = ["Politics", "Geopolitics", "Economy", "Finance", "Crypto", "Sports", "Esports", "Technology", "Entertainment", "Weather", "Science", "Culture"] as const;

export type EventMarket = {
  question: string;
  rule: string;
  yes: number;
  no: number;
  basketSide: "YES" | "NO";
  weight: number;
};

export type EditorialEvent = {
  slug: string;
  category: typeof eventCategories[number];
  secondary?: readonly (typeof eventCategories[number])[];
  title: string;
  summary: string;
  watch: string;
  search: string;
  cover: string;
  topic: string;
  series?: string[];
  sources: { publisher: string; title: string; url: string; context: string }[];
  markets: EventMarket[];
};

export const events: EditorialEvent[] = [
  {
    slug: "us-budget",
    category: "Politics", topic: "US budget", series: ["KXGOVTSHUT"],
    title: "The US funding deadline",
    summary: "Follow the budget negotiations, understand the contracts, and see how one deadline can affect several positions.",
    watch: "A vote, a signed funding measure, and the market’s resolution can happen at different times.",
    search: "shutdown",
    cover: "/event-capitol.webp",
    sources: [
      { publisher: "Congress.gov", title: "Appropriations legislation", url: "https://www.congress.gov/appropriations", context: "Reference for the text and status of funding bills." },
      { publisher: "U.S. House", title: "Floor schedule", url: "https://www.house.gov/legislative-activity", context: "Check when the House plans to take up legislation." },
    ],
    markets: [
      { question: "Will a funding lapse begin by the deadline?", rule: "In this example, YES if funding lapses by 12:01 a.m. ET on the specified date.", yes: 42, no: 61, basketSide: "YES", weight: 45 },
      { question: "Will the lapse last at least seven days?", rule: "YES if a lapse occurs and lasts seven consecutive calendar days.", yes: 27, no: 76, basketSide: "NO", weight: 30 },
      { question: "Will a funding measure be signed the same week?", rule: "YES if a funding measure is signed before the end of the specified week.", yes: 57, no: 46, basketSide: "YES", weight: 25 },
    ],
  },
  {
    slug: "fed-decision",
    category: "Economy", topic: "Fed", series: ["KXFED", "KXFEDDECISION"], cover: "/event-bank.webp",
    title: "The Fed’s next rate decision",
    summary: "Track the meeting calendar, compare rate outcomes, and see how a split between scenarios changes basket payouts.",
    watch: "The rate decision and the language in the statement can point to different developments.",
    search: "fed",
    sources: [
      { publisher: "Federal Reserve", title: "FOMC calendars and statements", url: "https://www.federalreserve.gov/monetarypolicy/fomccalendars.htm", context: "Meeting dates, policy statements, and minutes." },
    ],
    markets: [
      { question: "Will the Fed cut rates at the next meeting?", rule: "YES for any reduction in the upper bound of the target range.", yes: 38, no: 65, basketSide: "YES", weight: 40 },
      { question: "Will the Fed leave rates unchanged?", rule: "YES if the upper bound is unchanged at the next scheduled decision.", yes: 55, no: 48, basketSide: "NO", weight: 35 },
      { question: "Will the Fed cut by at least 50 basis points?", rule: "YES if the upper bound falls by at least 0.50 percentage points.", yes: 13, no: 90, basketSide: "NO", weight: 25 },
    ],
  },
  {
    slug: "inflation-release",
    category: "Economy", topic: "Inflation", series: ["KXCPI", "KXCPIYOY"], cover: "/event-market.webp",
    title: "The next US inflation print",
    summary: "See how different CPI thresholds can tie several positions to a single data release.",
    watch: "Check whether each contract uses monthly or annual inflation, and which series it names.",
    search: "cpi",
    sources: [
      { publisher: "Bureau of Labor Statistics", title: "Consumer Price Index releases", url: "https://www.bls.gov/cpi/", context: "CPI releases, data definitions and the publication calendar." },
    ],
    markets: [
      { question: "Will annual headline CPI exceed 3.0%?", rule: "YES when the published 12-month headline CPI change is greater than 3.0%.", yes: 39, no: 64, basketSide: "NO", weight: 40 },
      { question: "Will annual headline CPI exceed 3.2%?", rule: "YES when the same published annual CPI figure is greater than 3.2%.", yes: 22, no: 81, basketSide: "NO", weight: 30 },
      { question: "Will monthly core CPI exceed 0.3%?", rule: "YES when the month-over-month core CPI change is greater than 0.3%.", yes: 34, no: 69, basketSide: "YES", weight: 30 },
    ],
  },
  {
    slug: "ai-policy",
    category: "Technology", secondary: ["Politics"], topic: "AI", cover: "/event-chips.webp",
    title: "AI legislation on the Hill",
    summary: "Follow proposals from introduction to the floor, and distinguish political signals from legislative milestones.",
    watch: "A committee vote, passage by a chamber and enactment are separate milestones.",
    search: "AI legislation",
    sources: [
      { publisher: "Congress.gov", title: "Legislation search", url: "https://www.congress.gov/", context: "Verify bill text and legislative actions." },
    ],
    markets: [
      { question: "Will a proposal receive a floor vote this session?", rule: "YES if the specified proposal gets a recorded floor vote before adjournment.", yes: 37, no: 66, basketSide: "YES", weight: 50 },
      { question: "Will the specified proposal pass the House?", rule: "YES after recorded House passage before the stated deadline.", yes: 29, no: 74, basketSide: "YES", weight: 30 },
      { question: "Will the specified proposal become law?", rule: "YES if the proposal is enacted before the stated deadline.", yes: 16, no: 87, basketSide: "NO", weight: 20 },
    ],
  },
  {
    slug: "bitcoin-price", category: "Crypto", topic: "Bitcoin", cover: "/event-coin.webp", series: ["KXBTC", "KXBTCD"],
    title: "Bitcoin’s next price milestone", search: "Bitcoin",
    summary: "Compare a brief rally with a daily close above the same price.",
    watch: "Check the reference exchange, the observation window and the closing time.",
    sources: [{ publisher: "Coinbase", title: "Bitcoin price", url: "https://www.coinbase.com/price/bitcoin", context: "Compare recent trades with longer price moves." }],
    markets: [
      { question: "Will Bitcoin hit $100,000 this year?", rule: "YES if a BTC/USD trade on the reference exchange reaches $100,000 by December 31 UTC.", yes: 64, no: 38, basketSide: "YES", weight: 60 },
      { question: "Will Bitcoin finish the year above $100,000?", rule: "YES if the final BTC/USD trade of the year UTC is above $100,000.", yes: 46, no: 56, basketSide: "NO", weight: 40 },
    ],
  },
  {
    slug: "nba-finals", category: "Sports", topic: "Basketball", cover: "/event-basketball.webp", series: ["KXNBAGAME"],
    title: "The NBA Finals", search: "NBA",
    summary: "Follow the championship series from the opening tip to a possible Game 7.",
    watch: "The number of games played and the winning conference settle independently.",
    sources: [{ publisher: "NBA", title: "Schedule and results", url: "https://www.nba.com/schedule", context: "Official game results and upcoming fixtures." }],
    markets: [
      { question: "Will the NBA Finals go to Game 7?", rule: "YES if a seventh game tips off in the next NBA Finals.", yes: 33, no: 69, basketSide: "YES", weight: 50 },
      { question: "Will the West win the championship?", rule: "YES if the Western Conference champion wins the next Finals.", yes: 52, no: 50, basketSide: "NO", weight: 50 },
    ],
  },
  {
    slug: "lunar-flight", category: "Science", secondary: ["Technology"], topic: "Space", cover: "/event-space.webp",
    title: "The next crewed lunar mission", search: "moon",
    summary: "Follow the launch window and the milestones between liftoff and lunar orbit.",
    watch: "A launch attempt and a successful flight are separate milestones.",
    sources: [{ publisher: "NASA", title: "Artemis", url: "https://www.nasa.gov/humans-in-space/artemis/", context: "Mission plans and launch updates." }],
    markets: [
      { question: "Will NASA launch a crewed lunar flight this year?", rule: "YES if a crewed Artemis mission bound for the Moon lifts off by December 31 UTC.", yes: 57, no: 45, basketSide: "YES", weight: 65 },
      { question: "Will the crew enter lunar orbit this year?", rule: "YES if NASA confirms lunar orbit insertion with crew aboard by December 31 UTC.", yes: 31, no: 71, basketSide: "NO", weight: 35 },
    ],
  },
  {
    slug: "sp500", category: "Finance", topic: "Stocks", cover: "/event-street.webp", series: ["KXINX"],
    title: "The S&P 500 at the close", search: "S&P 500",
    summary: "Compare the closing level with the market’s intraday high.",
    watch: "An intraday record does not guarantee a record close.",
    sources: [{ publisher: "S&P Dow Jones Indices", title: "S&P 500", url: "https://www.spglobal.com/spdji/en/indices/equity/sp-500/", context: "Index levels and methodology." }],
    markets: [
      { question: "Will the S&P 500 set a record this week?", rule: "YES if the index exceeds its previous all-time high during regular trading this week.", yes: 48, no: 54, basketSide: "YES", weight: 55 },
      { question: "Will the index post a record close this week?", rule: "YES if an official daily close exceeds the prior record close this week.", yes: 32, no: 70, basketSide: "NO", weight: 45 },
    ],
  },
  {
    slug: "atlantic-storms", category: "Weather", topic: "Hurricanes", cover: "/event-storm.webp",
    title: "Atlantic hurricane season", search: "hurricane",
    summary: "Compare the number of named storms with the number that reach hurricane strength.",
    watch: "Follow the final storm classification in the season archive.",
    sources: [{ publisher: "National Hurricane Center", title: "Storm archive", url: "https://www.nhc.noaa.gov/data/", context: "Storm tracks, strength and seasonal totals." }],
    markets: [
      { question: "Will the Atlantic see 15 named storms this season?", rule: "YES for at least 15 named Atlantic storms in the season archive.", yes: 59, no: 43, basketSide: "YES", weight: 60 },
      { question: "Will eight storms become hurricanes?", rule: "YES for at least eight Atlantic hurricanes in the same season.", yes: 40, no: 62, basketSide: "NO", weight: 40 },
    ],
  },
  {
    slug: "music-charts", category: "Entertainment", secondary: ["Culture"], topic: "Music", cover: "/event-music.webp",
    title: "The race for the Hot 100", search: "Billboard",
    summary: "Follow new releases and returning hits on the weekly singles chart.",
    watch: "A new number one can be a returning song or a debut.",
    sources: [{ publisher: "Billboard", title: "Hot 100", url: "https://www.billboard.com/charts/hot-100/", context: "Weekly rankings and chart history." }],
    markets: [
      { question: "Will a new song top the Hot 100 next week?", rule: "YES if the next published number one differs from this week’s number one.", yes: 44, no: 58, basketSide: "YES", weight: 60 },
      { question: "Will a song debut at number one?", rule: "YES if next week’s chart leader has never previously appeared on the Hot 100.", yes: 17, no: 85, basketSide: "NO", weight: 40 },
    ],
  },
  {
    slug: "champions-league", category: "Sports", topic: "Soccer", cover: "/event-stadium.webp",
    title: "Champions League final", search: "Champions League",
    summary: "Follow regulation goals and the chance of extra time in the final.",
    watch: "Regulation includes stoppage time. A penalty shootout is scored separately.",
    sources: [{ publisher: "UEFA", title: "Champions League fixtures", url: "https://www.uefa.com/uefachampionsleague/fixtures-results/", context: "Official schedule and match reports." }],
    markets: [
      { question: "Will the Champions League final go to extra time?", rule: "YES if the next final is tied after regulation.", yes: 26, no: 76, basketSide: "YES", weight: 45 },
      { question: "Will both teams score in regulation?", rule: "YES if each team scores at least once before extra time.", yes: 53, no: 49, basketSide: "NO", weight: 55 },
    ],
  },
  {
    slug: "office-vacancy", category: "Finance", topic: "Real estate", cover: "/event-skyline.webp",
    title: "US commercial real estate", search: "real estate",
    summary: "Compare changes in commercial property values over two different time horizons.",
    watch: "Check the series and the period used for the comparison.",
    sources: [{ publisher: "FRED", title: "US commercial property prices", url: "https://fred.stlouisfed.org/series/COMREPUSQ159N", context: "Quarterly changes in commercial prices." }],
    markets: [
      { question: "Will US commercial property prices rise this quarter?", rule: "YES if the quarterly index rises from the previous quarter.", yes: 51, no: 51, basketSide: "YES", weight: 50 },
      { question: "Will prices be higher than a year ago?", rule: "YES if the same index exceeds its value four quarters earlier.", yes: 56, no: 46, basketSide: "NO", weight: 50 },
    ],
  },
  {
    slug: "global-summit", category: "Geopolitics", topic: "Diplomacy", cover: "/event-skyline.webp",
    title: "The next G20 communiqué", search: "G20 summit",
    summary: "Track what leaders agree to in their final statement at the next G20 summit.",
    watch: "Check the final joint declaration. A remark by an individual leader may never make the official text.",
    sources: [{ publisher: "G20", title: "Summit documents", url: "https://g20.org/", context: "Published statements from the summit." }],
    markets: [
      { question: "Will G20 leaders issue a joint declaration?", rule: "YES if the G20 publishes a joint leaders’ declaration within 48 hours of the next summit closing.", yes: 72, no: 30, basketSide: "YES", weight: 50 },
      { question: "Will the declaration mention tariffs?", rule: "YES if the English text includes the word tariff or tariffs within that window.", yes: 35, no: 67, basketSide: "NO", weight: 50 },
    ],
  },
  {
    slug: "esports-finals", category: "Esports", topic: "Counter-Strike", cover: "/event-chips.webp",
    title: "Counter-Strike Major final", search: "Counter-Strike Major",
    summary: "Follow the map results and the official score in the next Major final.",
    watch: "An overtime map and a deciding map describe different parts of a series.",
    sources: [{ publisher: "HLTV", title: "Tournament results", url: "https://www.hltv.org/results", context: "Check final series scores and individual maps." }],
    markets: [
      { question: "Will the next Major final go the distance?", rule: "YES if every possible map in the next completed Counter-Strike Major final is played.", yes: 41, no: 61, basketSide: "YES", weight: 60 },
      { question: "Will any map go to overtime?", rule: "YES if the official result records overtime on at least one map of the same final.", yes: 36, no: 66, basketSide: "NO", weight: 40 },
    ],
  },
];

export function matchesCategory(event: EditorialEvent, category: string) {
  return !category || event.category === category || Boolean(event.secondary?.some(value => value === category));
}
