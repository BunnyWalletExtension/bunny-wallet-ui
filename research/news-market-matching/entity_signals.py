"""Deterministic English signals for news and market text. No qrels or feed categories."""
import calendar
from dataclasses import dataclass
from decimal import Decimal
import re
import unicodedata

from retrieve import URL

# Each entry groups aliases of a single entity, not related people or organizations.
VOCAB = {
    'person': [
        'donald trump|donald j trump|president trump|trump', 'elon musk|musk',
        'taylor swift', 'jerome powell|jay powell', 'jensen huang', 'sam altman',
        'vitalik buterin|vitalik', 'satoshi nakamoto|satoshi', 'joe biden|biden',
        'kevin warsh|warsh', 'vladimir putin|putin', 'volodymyr zelenskyy|zelenskyy|zelensky',
    ],
    'asset': ['bitcoin|btc|xbt|bitcoins','ethereum|eth|ether','solana|sol','xrp',
              'dogecoin|doge','zcash|zec','litecoin|ltc','cardano|ada','tether|usdt'],
    'org': [
        'federal reserve|fed|us federal reserve','federal open market committee|fomc',
        'bank of england|boe','bank of japan|boj','european central bank|ecb',
        'bank of canada','bank of mexico|banxico','reserve bank of australia|rba',
        'united nations|un','nato|north atlantic treaty organization','european union|eu',
        'securities and exchange commission|sec', 'nasa','spacex|space x','openai|open ai',
        'microsoft|msft','apple|aapl','tesla|tsla','nvidia|nvda','amazon|amzn',
        'alphabet|googl','google','meta platforms|meta','oracle|orcl','anthropic',
        'gamestop|gme','ebay','netflix|nflx','micron|mu','salesforce|crm',
        'democratic party|democrats|democratic','republican party|republicans|gop',
    ],
    'location': [
        'united states|united states of america|usa|us','united kingdom|uk|britain',
        'new york city|nyc','los angeles|la','san francisco','washington dc',
        'tokyo','london','paris','chicago','miami','beijing','taiwan','china',
        'canada','mexico','japan','ukraine','russia','iran','israel','france','germany',
        'india','australia','england','california','texas','florida','mississippi',
    ],
    'team': ['manchester united|man utd|man united|mufc','manchester city|man city',
             'real madrid','arsenal', 'los angeles lakers|la lakers|lakers',
             'golden state warriors|warriors','natus vincere|navi|na vi','team vitality|vitality'],
    'league': ['nba|national basketball association','nfl|national football league',
               'mlb|major league baseball','nhl|national hockey league','champions league|ucl',
               'premier league|epl','formula 1|formula one|f1','world cup','ufc'],
    'product': ['grand theft auto vi|grand theft auto 6|gta vi|gta 6|gta6',
                'grand theft auto vii|grand theft auto 7|gta vii|gta 7|gta7',
                'counter strike 2|cs2|counter strike','league of legends|lol','dota 2',
                'valorant','chatgpt|chat gpt','iphone','starship','james bond',
                'academy awards|oscars|oscar|academy award','grammy awards|grammys'],
    'index': ['s&p 500|sp500|s&p500','nasdaq 100|nasdaq100','dow jones|djia',
              'consumer price index|cpi','gross domestic product|gdp'],
}
STRICT_CASE = {'us','la','un','sol','ada','mu','lol','crm','sec','eth','boe'}
ALIASES = {a:(kind,group.split('|')[0]) for kind,entries in VOCAB.items()
           for group in entries for a in group.split('|')}
KNOWN = re.compile(r'(?<!\w)(?:'+'|'.join(map(re.escape,sorted(ALIASES,key=len,reverse=True)))+r')(?!\w)',re.I)
NAME = re.compile(r"\b[A-Z][a-zA-Z']{2,}(?:\s+[A-Z][a-zA-Z']{2,}){1,3}\b|\b[A-Z]{2,7}\b")
STOP = set('will what when who how where why does has have which can did would could should is are the and not '
           'next new latest before after between end date more than that this for from first over under '
           'against years year price stock market world top biggest time high rate rates decision meeting '
           'win winner team game president prime minister news vs yes no today tomorrow yesterday'.split())
MONTHS={n.lower():m for names in (calendar.month_name,calendar.month_abbr) for m,n in enumerate(names) if n}
STOP.update(MONTHS)

# An event here denotes a predicate or variable, not a direction or a forecast.
EVENT_PATTERNS = {
    'policy_rate':r'interest rates?|(?:rate|rates) (?:hikes?|cut|cuts|decision)|(?:hikes?|cuts?|raises?|lowers?|holds?|raised|lowered) (?:interest )?rates?|fomc|fed decision|basis points?|bps',
    'inflation':r'inflation|cpi|consumer price index',
    'jobs':r'jobs|unemployment|payrolls?',
    'recession':r'recession|economic contraction',
    'price':r'prices?|trades? (?:at|above|below)|trading at|(?:reach|hit|cross|break|exceed) \$[\d,.]+[km]?',
    'earnings':r'earnings|eps|quarterly results|profits?',
    'valuation':r'market cap(?:italization)?|valuation|valued at',
    'listing':r'ipo|go(?:es|ing)? public|initial public offering',
    'merger':r'merger|acqui(?:re|red|res|sition)|takeover|bought by|buyout',
    'default':r'bankruptcy|bankrupt|chapter 11',
    'election':r'elections?|presidential (?:race|hopeful)|elected|ballot|polls?|mayoral race',
    'nomination':r'nomin(?:ee|ees|ated|ation)|primaries|primary|candidacy|represent the (?:democrats|republicans)',
    'budget':r'shutdown|shut down|government open|funding lapse',
    'law':r'legislation|enact\w*|bill|signed into law|ban|moratorium',
    'diplomacy':r'peace (?:deal|talks|agreement)|ceasefire|truce|sanctions?',
    'trade':r'tariffs?|trade (?:deal|agreement|talks)',
    'champion':r'finals?|champions?|championship|trophy|win the (?:league|major)|title race',
    'match':r'defeat\w*|beat|beats|match|game|series|playoffs?',
    'award':r'awards?|mvp|grammy\w*|oscars?|best (?:actor|picture|actress)',
    'release':r'releas\w*|launch date|debut\w*',
    'sales':r'sales|units sold|copies sold|sell\w*',
    'box_office':r'box office|opening weekend|first weekend|grossing|ticket sales',
    'casting':r'cast|casting|starring|portray\w*|play(?:ing)? james bond',
    'streaming':r'netflix|spotify|streams?|streaming|billboard|charts?',
    'temperature':r'temperature\w*|heatwave|heat wave|hottest|coldest|high be in|how hot|degrees',
    'snow':r'snow\w*|blizzard',
    'storm':r'hurricane\w*|storm\w*|typhoon|tornado',
    'rain':r'rain\w*|precipitation|flood\w*',
    'quake':r'earthquakes?|quake|seismic',
    'spaceflight':r'launch(?:es|ed|ing)?|lift off|liftoff|lunar|orbit|spacecraft',
    'ai_model':r'ai models?|llms?|language models?|chatgpt|benchmarks?',
}
EVENTS={k:re.compile(r'\b(?:'+p+r')\b',re.I) for k,p in EVENT_PATTERNS.items()}
DATE = re.compile(r'\b('+'|'.join(MONTHS)+r')\b\.?(?:\s+([0-3]?\d)(?:st|nd|rd|th)?\b)?(?:,?\s+(20\d\d))?',re.I)
YEAR = re.compile(r'(?<![$\w])20\d\d\b(?![%]|,\d)')
ISO = re.compile(r'\b(20\d\d)-(\d\d)-(\d\d)\b')
NUMBER = re.compile(
    r'(?<![\w.])(?P<currency>\$|usd\s*)?(?P<value>[+−-]?(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?)'
    r'(?:\s*(?P<scale>trillion|billion|million|thousand|bn|[kmbt])\b)?'
    r'(?:\s*(?P<unit>percentage points?\b|basis points?\b|bps?\b|percent\b|%|usd\b|dollars?\b|°\s*[fc]\b|degrees? (?:fahrenheit|celsius)\b))?',re.I)
SCALES={'k':3,'thousand':3,'million':6,'m':6,'bn':9,'billion':9,'b':9,'trillion':12,'t':12}


@dataclass(frozen=True)
class Signals:
    surface: frozenset
    entities: frozenset
    events: frozenset
    dates: frozenset
    amounts: frozenset

    def describe(self):
        return {k:sorted(v) for k,v in vars(self).items()}


def normalize(text):
    text=URL.sub(' ',text).replace('’',"'").replace('−','-')
    text=''.join(c for c in unicodedata.normalize('NFKD',text) if not unicodedata.combining(c))
    text=re.sub(r"(?<=\w)'s\b",'',text)
    text=re.sub(r'\b(?:[A-Z]\.){2,}',lambda m:m[0].replace('.',''),text)
    return ' '.join(re.sub(r'(?<=[a-zA-Z])[-–](?=[a-zA-Z])',' ',text).split())


def names(text):
    surface,entities=set(),set()
    masked=list(text)
    for m in KNOWN.finditer(text):
        word=m[0].lower()
        if word in STRICT_CASE and not m[0].isupper():
            continue
        kind,canonical=ALIASES[word]
        surface.add(word)
        entities.add(kind+':'+canonical)
        masked[m.start():m.end()]='|'*len(m[0])
    # Preserve exact multi-word names outside the vocabulary as weak, untyped signals.
    for m in NAME.finditer(''.join(masked)):
        words=m[0].lower().split()
        while words and words[0] in STOP:
            words.pop(0)
        while words and words[-1] in STOP:
            words.pop()
        if not words or (len(words)==1 and not m[0].isupper()) or any(w in STOP for w in words):
            continue
        phrase=' '.join(words)
        surface.add(phrase)
        entities.add('name:'+phrase)
    return frozenset(surface),frozenset(entities)


def dates(text):
    result=set()
    for m in ISO.finditer(text):
        year,month,day=map(int,m.groups())
        if 1<=month<=12 and 1<=day<=calendar.monthrange(year,month)[1]:
            result.add((year,month,day))
    for m in DATE.finditer(text):
        if m[1].lower()=='may' and not (m[2] or m[3]) and not re.search(r'\b(in|by|during|before|after|this|next) $',text[:m.start()],re.I):
            continue
        day=int(m[2] or 0)
        if day<=31:
            year=int(m[3] or 0)
            month=MONTHS[m[1].lower()]
            if not day or day<=calendar.monthrange(year or 2000,month)[1]:
                result.add((year,month,day))
    for year in map(int,YEAR.findall(ISO.sub(' ',text))):
        if not any(d[0]==year for d in result):
            result.add((year,0,0))
    return frozenset(result)


def quantities(text):
    result=set()
    text=re.sub(r'\b(?:1/4|quarter)[ -](?:percentage[ -])?point\b','25 bps',text,flags=re.I)
    for m in NUMBER.finditer(text):
        scale=(m['scale'] or '').lower()
        unit=(m['unit'] or '').lower()
        value=Decimal(m['value'].replace(',','').replace('−','-'))*(10**SCALES.get(scale,0))
        if unit.startswith('percentage point'):
            kind='bps'
            value*=100
        elif unit.startswith(('bp','basis')):
            kind='bps'
        elif unit in ('percent','%'):
            kind='percent'
        elif m['currency'] or unit in ('usd','dollar','dollars'):
            kind='usd'
        elif unit.startswith(('°','degree')):
            kind='fahrenheit' if unit.endswith(('f','fahrenheit')) else 'celsius'
        elif scale in ('million','billion','trillion','thousand'):
            kind='count'
        else:
            continue
        result.add((kind,format(value.normalize(),'f')))
    return frozenset(result)


def extract(raw):
    text=normalize(raw)
    surface,entities=names(text)
    return Signals(surface,entities,frozenset(k for k,p in EVENTS.items() if p.search(text)),
                   dates(text),quantities(text))


def time_match(left,right):
    # Zero in a date tuple denotes unspecified precision. Never infer a year from expiry.
    scores=[]
    for a in left:
        for b in right:
            comparable=[x==y for x,y in zip(a,b) if x and y]
            if comparable:
                scores.append(len(comparable)/3 if all(comparable) else -1.)
    return max(scores,default=0.)


def amount_match(left,right):
    if left & right:
        return 1.
    # Different thresholds can still be relevant. Only a small demotion within the same unit.
    return -.25 if {u for u,_ in left}&{u for u,_ in right} else 0.
