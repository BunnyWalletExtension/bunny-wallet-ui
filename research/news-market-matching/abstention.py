"""Evidence gates after retrieval. Scores are counts of signals, never probabilities."""
import calendar
from dataclasses import dataclass
import re

from entity_signals import extract, normalize, time_match
from retrieve import document_text, tokens

DEPTH = 30
# Frozen for shadow evaluation. See abstention_eval.py for the development sweep.
EVENT_MIN = 3
DIRECT_MIN = 3
SEMANTIC_MIN = .87
GENERIC = set('about after before among says said that this their with will from what would when '
              'over under than more could into have next year years month week today last first other '
              'high record new latest time win wins price stock market best still there world news '
              'reach above below between against here just happen does during going meet days'.split())
# Extra attributes are used only by this policy. Do not change the locked retrieval features.
QUALIFIERS = (
    (r'\bcore\b',r'\b(?:headline|all items)\b'),
    (r'\b(?:yoy|year over year|annual)\b',r'\b(?:mom|month over month|monthly)\b'),
    (r'\b(?:quarterly|qoq|quarter over quarter)\b',r'\b(?:mom|month over month|monthly|yoy|year over year)\b'),
)
LOCAL = {'temperature','snow','rain','storm','quake','election','outbreak','inflation','jobs','policy_rate'}
SPORT = {'match','champion'}
# A single name is not enough to identify a particular match.
MATCHUP = re.compile(r'\b(?:vs\.?|versus|beat|beats|defeat(?:s|ed)?|lost to|loss to|against)\s+', re.I)
PRICE = re.compile(r'\b(?:at|above|below|hits?|hit|falls? to|reaches?|breaks?|crosses?|to|close[sd]?|drops? to|under|over)\s+\$',re.I)


@dataclass(frozen=True)
class Evidence:
    text: str
    entities: frozenset
    events: frozenset
    dates: frozenset
    amounts: frozenset
    words: frozenset
    proper: frozenset


def evidence(text,parsed=None):
    p = parsed or extract(text)
    raw = normalize(text)
    proper = {w.lower() for w in re.findall(r'\b[A-Z][A-Za-z]{3,}\b',raw)}-GENERIC
    text = raw.lower()
    events,entities = set(p.events),set(p.entities)
    if re.search(r'\b(?:measles|outbreak|infections?|cases of)\b',text):
        events.add('outbreak')
    if re.search(r'\b(?:gdp|gross domestic product)\b',text):
        events.add('gdp')
    for code in re.findall(r'\b(?:g[0-9]+|cop[0-9]+)\b',text):
        entities.add('summit:'+code)
        events.add('summit')
    if re.search(r'\b(?:pgl major|world cup|super bowl|olympics)\b',text):
        events.add('tournament')
    if re.search(r'\b(?:el nino|la nina)\b',text):
        events.add('climate')
        for name in ('el nino','la nina'):
            if name in text:
                entities.add('climate:'+name)
    if re.search(r'\b(?:interest rates?|rate hikes?|rate cuts?)\b',text):
        events.add('policy_rate')
    if re.search(r'\b(?:french|british|american|german|chinese)\b',text):
        for adjective,country in [('french','france'),('british','united kingdom'),('american','united states'),
                                  ('german','germany'),('chinese','china')]:
            if re.search(r'\b'+adjective+r'\b',text):
                entities.add('location:'+country)
    if MATCHUP.search(text) and not events & {'earnings','law','election','trade'}:
        events.add('match')
    elif events & {'earnings','law','election','trade'}:
        events.discard('match')
    if re.search(r'\b(?:prime minister|president|secretary general|ambassador)\b',text):
        events.add('office')
    if re.search(r'\b(?:who|which team|which club)\b',text) and events & {'award','champion','election'}:
        events.add('open_question')
    if any(e.startswith(('asset:','org:','index:')) for e in entities) and PRICE.search(text) and not events:
        events.add('price')
    if 'policy_rate' in events and 'org:federal open market committee' in entities:
        entities.add('org:federal reserve')
    words = frozenset(w for w in tokens(text) if len(w)>=4 and w.isalpha() and w not in GENERIC)
    return Evidence(text,frozenset(entities),frozenset(events),p.dates,p.amounts,words,frozenset(proper))


def typed(row,kind):
    return {e for e in row.entities if e.startswith(kind+':')}


def mismatch(q,d):
    for kind in ('asset','index','team','product','org','person','location','league'):
        a,b = typed(q,kind),typed(d,kind)
        if a and b and a.isdisjoint(b):
            return 'entity'
    if (q.events | d.events) & {'trade','diplomacy','merger'}:
        for kind in ['location','org']:
            a,b = typed(q,kind),typed(d,kind)
            if a-b and b-a:
                return 'counterparty'
    if q.events and d.events and q.events.isdisjoint(d.events):
        return 'predicate'
    if q.dates and d.dates and time_match(q.dates,d.dates)<0:
        return 'period'
    if q.amounts and d.amounts and q.amounts.isdisjoint(d.amounts):
        if {u for u,_ in q.amounts}.isdisjoint(u for u,_ in d.amounts):
            return 'quantity'
        # A reported value and a different strike can still concern the same event.
        if not (q.events & d.events & {'inflation','price','temperature'}):
            return 'quantity'
    for left,right in QUALIFIERS:
        if ((re.search(left,q.text) and re.search(right,d.text)) or
                (re.search(right,q.text) and re.search(left,d.text))):
            return 'measure'
    return None


def covers_period(q,b):
    for year,month,day in q.dates:
        # A by-month deadline includes the last day of the named month.
        if year and month and not day and re.search(r'\bby (?:the end of )?'+calendar.month_name[month].lower()+r'\b',q.text):
            day = calendar.monthrange(year,month)[1]
        if all(not y or x==y for x,y in zip((year,month,day),b)):
            return True
    return False


def pair(q,d,cosine=None,semantic_min=SEMANTIC_MIN):
    """Return evidence points, eligibility for an individual ticker and an audit reason."""
    conflict = mismatch(q,d)
    if conflict:
        return 0,False,conflict
    common = q.entities & d.entities
    subjects = {e for e in common if not e.startswith(('location:','league:','name:'))}
    predicates = q.events & d.events
    names = {e for e in common if e.startswith('name:') and ' ' in e}
    if predicates & {'champion','match'}:
        subjects |= typed(q,'league') & typed(d,'league')
    if predicates & LOCAL:
        subjects |= typed(q,'location') & typed(d,'location')
    shared = q.words & d.words
    # Words that simply repeat the subject cannot count as independent evidence.
    extra = shared - {w for e in common for w in tokens(e.split(':',1)[1])}
    semantic = cosine is not None and cosine>=semantic_min
    exact_name = (q.proper & d.proper) - {'price','stock','team','election','bitcoin','president','rate','rates'}
    if not subjects and not names and len(shared)<3 and not (
            exact_name and (semantic or (predicates and q.amounts & d.amounts))):
        return 0,False,'no_subject'
    if not predicates and len(extra)<2 and not semantic:
        return 0,False,'no_predicate'
    if (q.events | d.events) & SPORT:
        teams = typed(q,'team') & typed(d,'team')
        if (MATCHUP.search(q.text) or MATCHUP.search(d.text)) and len(teams)<2:
            if len(shared)<3 or len(extra)<2:
                return 0,False,'participants'
    score = (2 if subjects or names else 1) + bool(predicates) + (len(extra)>=2)
    score += semantic
    score += bool(q.amounts & d.amounts) + (time_match(q.dates,d.dates)>0)
    if not predicates or not (subjects or names):
        return score,False,'context_only'
    if 'open_question' in q.events:
        return score,False,'needs_subject'
    if predicates=={'office'}:
        if len(extra)<2 and not semantic:
            return 0,False,'no_predicate'
        return score,False,'context_only'
    if d.dates and not all(covers_period(q,b) for b in d.dates):
        return score,False,'needs_period'
    if q.dates and not d.dates:
        return score,False,'needs_period'
    if q.amounts!=d.amounts:
        return score,False,'needs_quantity'
    if predicates & {'casting','tournament','summit','outbreak','climate'} and not (names or typed(q,'person') & typed(d,'person')):
        return score,False,'needs_subject'
    if predicates & SPORT and len(typed(q,'team') & typed(d,'team'))<2:
        return score,False,'needs_participants'
    if predicates & {'price','inflation','policy_rate','temperature'} and (
            len(q.dates)>1 or len(q.amounts)>1 or len(d.dates)>1 or len(d.amounts)>1):
        return score,False,'ambiguous_conditions'
    if predicates & {'price','temperature','inflation','policy_rate'} and not (d.dates and d.amounts):
        return score,False,'needs_conditions'
    if predicates & {'price','policy_rate','inflation','gdp'} and not any(
            typed(q,k) & typed(d,k) for k in ('asset','index','org')):
        return score,False,'needs_subject'
    if any(typed(d,kind)-typed(q,kind) for kind in ('asset','person','team','location','org','product','index')):
        return score,False,'needs_subject'
    if predicates & {'inflation','gdp'} and any(
            re.search(p,d.text) and not re.search(p,q.text) for group in QUALIFIERS for p in group):
        return score,False,'needs_measure'
    return score,True,'matched'


def inspect_candidates(text,keys,docs,parsed=None,similarities=None,semantic_min=SEMANTIC_MIN):
    query = evidence(text)
    entries = []
    for key in keys[:DEPTH]:
        doc = docs[key]
        row = evidence(document_text(doc),parsed[key] if parsed is not None else None)
        cosine = similarities.get(key) if similarities else None
        score,can_show,reason = pair(query,row,cosine,semantic_min)
        entries.append((key,doc.get('event_ticker'),score,can_show,reason))
    return entries


def decide(entries,event_min=EVENT_MIN,direct_min=DIRECT_MIN):
    """Keep RRF order within a tier. Never fabricate an event ID from a ticker."""
    direct,events = [],[]
    seen = set()
    for key,event,points,eligible,_ in entries:
        if eligible and points>=direct_min and (event or key) not in seen:
            direct.append(key)
            seen.add(event or key)
        if event and points>=event_min and event not in events:
            events.append(event)
    if direct:
        return dict(mode='direct',tickers=direct[:3],events=[],reason='matched')
    if events:
        return dict(mode='event',tickers=[],events=events[:3],reason='event_only')
    reason = 'no_candidates' if not entries else 'insufficient_evidence'
    return dict(mode='abstain',tickers=[],events=[],reason=reason)
