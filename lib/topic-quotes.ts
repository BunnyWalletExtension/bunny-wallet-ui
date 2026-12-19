import type { Article, Topic } from "./news.ts";

export type TopicQuote = {
  ticker: string;
  eventTicker: string;
  eventTitle: string;
  title: string;
  closeAt: string;
  yes: number;
  no: number;
  volume: number;
  series: string;
};

export type TopicQuotes = { markets: TopicQuote[]; checked: number; partial: boolean };
export type TopicSelection = { venue?: "kalshi" | "polymarket"; article: Article; topic: Topic; offset: number };

const seriesTerms: Record<string, RegExp> = {
  KXNCAAFGAME: /\b(CFP|college football|bowl game|quarterback)\b/i,
  KXNCAAF: /\b(CFP|college football|bowl game)\b/i,
  KXNBAGAME: /\b(NBA|Lakers|Knicks|Celtics|Blazers|Clippers|Warriors)\b/i,
  KXNFLGAME: /\b(NFL|Patriots|Pats|Cowboys|Super Bowl|touchdown)\b/i,
  KXEPLGAME: /\b(soccer|premier league|EPL)\b/i,
  KXNHLGAME: /\b(NHL|hockey)\b/i,
  KXCS2GAME: /\b(CS2|Counter.Strike|HLTV)\b/i,
  KXVALORANTGAME: /\bvalorant\b/i,
  KXBTCD: /\b(bitcoin|BTC)\b/i,
  KXETHD: /\b(ethereum|ETH|ether)\b/i,
  KXFEDDECISION: /\b(Fed|FOMC|interest rates?)\b/i,
  KXWTI: /\b(oil|crude|WTI)\b/i,
  KXINX: /\bS&P\b/i,
  KXH200REVOKE: /\b(H200|chips?|semiconductors?)\b/i,
  KXCBDECISIONENGLAND: /\b(UK|Britain|Bank of England|British)\b/i,
  KXTOPLLMGENERAL: /\b(AI|LLM|artificial intelligence)\b/i,
  KXCPI: /\b(inflation|CPI)\b/i,
};

const common = new Set("will with what they this that from have been under after before more over about next year best says into price above below between first wins when than their game college state team games another world public decide announces time sets among season record markets takes current today".split(" "));
function terms(value: string) {
  return new Set((value.toLowerCase().match(/[a-z]{4,}/g) ?? []).filter(t => !common.has(t)));
}

// These are browsing suggestions only. The direct-match decision stays with the matcher.
export function browseTopic(article: Article, rows: TopicQuote[], offset: number, now: number) {
  const headline = terms(article.title);
  const context = article.title + " " + article.summary;
  const body = terms(article.summary);
  const scored = rows.filter(row => Date.parse(row.closeAt) > now).map(row => {
    let score = seriesTerms[row.series]?.test(context) ? 3 : 0;
    if (row.series === "KXNBAGAME") {
      if (/\bBlazers\b/i.test(context) && /\bPortland\b/.test(row.eventTitle)) score += 6;
      if (/\bClippers\b/i.test(context) && /\bLos Angeles C\b/.test(row.eventTitle)) score += 6;
      if (/\bLakers\b/i.test(context) && /\bLos Angeles L\b/.test(row.eventTitle)) score += 6;
    }
    if (row.series === "KXNFLGAME" && /\b(Patriots|Pats)\b/i.test(context) && /New England/.test(row.eventTitle)) score += 6;
    for (const term of terms(row.eventTitle + " " + row.title)) {
      if (headline.has(term)) score += 4;
      else if (body.has(term)) score++;
    }
    return { row, score };
  }).sort((a,b) => b.score - a.score || b.row.volume - a.row.volume);
  // Give different events a turn when a story doesn't identify a particular subject.
  const seen = new Set<string>();
  const primary: typeof scored = [], rest: TopicQuote[] = [];
  for (const candidate of scored) {
    const { row } = candidate;
    if (seen.has(row.eventTicker)) rest.push(row);
    else primary.push(candidate);
    seen.add(row.eventTicker);
  }
  const tied = primary.filter(item => item.score === primary[0].score).length;
  if (tied > 1) {
    const start = offset % Math.min(10, tied);
    primary.unshift(...primary.splice(start, 1));
  }
  return [...primary.map(item => item.row), ...rest].slice(0, 6);
}
