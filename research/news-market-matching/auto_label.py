"""Suggest provisional event and contract grades from English text and catalog terms."""
import calendar
from collections import defaultdict
from datetime import date
from decimal import Decimal
import random
import re

from build import utc

MONTHS = {name.lower(): month for names in (calendar.month_name, calendar.month_abbr)
          for month, name in enumerate(names) if name}
MONTH = re.compile(r'\b(' + '|'.join(MONTHS) + r')\b', re.I)
CPI = re.compile(r'\b(cpi|inflation|consumer price index)\b', re.I)
FED = re.compile(r'\b(fed|fomc|federal reserve|federal funds|federal open market committee)\b', re.I)
POLITICS = re.compile(r'\b(shutdown|shut down|h\.?\s*r\.?\s*5371)\b', re.I)
DECISION = re.compile(r'\b(rates?|hikes?|hiked|raises?|raised|cuts?|easing|verdict|target range|'
                      r'upper bound|policy meeting|decision|fomc|federal open market committee|interest rates?)\b', re.I)
EXCLUDE = re.compile(r'\b(discount rate|college fed challenge|fednow|approval of application|'
                     r'enforcement actions?|service[s]? the federal reserve banks provide)\b', re.I)
YEARLY = re.compile(r'\b(annual|yoy|year[- ]on[- ]year|year[- ]over[- ]year|twelve months|12 months)\b',re.I)
MONTHLY = re.compile(r'\b(monthly|mom|month[- ]over[- ]month)\b', re.I)
NUMBER = re.compile(r'(?<![\d.])([+\-−]?\d+(?:\.\d+)?)\s*(%|percent\b|bps?\b|basis points?\b)', re.I)
INCOMPATIBLE = re.compile(r'\b(at least|at most|less than|below|under|up to|no more than|not above)\b|[≤≥<]|>=', re.I)
GREATER = re.compile(r'(?:\b(?:above|exceed\w*|more than|over|greater than)|>)\s*[+\-−]?\d', re.I)


def period_from_text(text, kind, reference, grouped):
    """Use a stated month/year first. A close date is only a clue for undated news."""
    dates = list(MONTH.finditer(text))
    if dates:
        mention = dates[0]
        month = MONTHS[mention[0].lower()]
        year = re.search(r'\b20\d\d\b',text[mention.end():mention.end()+22])
        if year:
            return date(int(year[0]),month,1), 'Kỳ nêu trong tin'
        if reference:
            options = [date(reference.year + offset,month,1) for offset in (-1,0,1)]
            return min(options,key=lambda d:abs((d-reference).days)), 'Năm suy từ ngày nguồn'
    if reference:
        choices = []
        for docs in grouped.values():
            d = docs[0]
            if d['series'] != kind:
                continue
            close = utc(d['close_at']).date()
            delta = abs((close-reference).days)
            if delta <= 7:
                choices.append((delta,close))
        if choices:
            close = min(choices)[1]
            if kind == 'KXCPI':
                return date(close.year-int(close.month==1),close.month-1 or 12,1), 'Ước kỳ CPI từ lịch đóng'
            return close.replace(day=1), 'Ước kỳ họp từ lịch đóng'
    return None, 'Thiếu kỳ tham chiếu'


def contract_period(doc):
    match = re.search(r'-(\d\d)([A-Z]{3})$',doc['event_ticker'])
    if match and match[2].lower() in MONTHS:
        return date(2000+int(match[1]),MONTHS[match[2].lower()],1)


def number_and_unit(text):
    if re.search(r'\b(?:1/4|quarter)[ -](?:percentage[ -])?point', text, re.I):
        return Decimal(25), 'bps'
    match = NUMBER.search(text)
    if match:
        unit = '%' if match[2].lower() in ('%', 'percent') else 'bps'
        return Decimal(match[1].replace('−','-')), unit
    return None, None


def decision_strike(text, value, unit):
    if re.search(r'\b(unchanged|hold rates|no change)\b',text,re.I):
        return {'Hike':'0'}
    if INCOMPATIBLE.search(text):
        return None
    if unit != 'bps':
        return None
    if re.search(r'\b(cut|lower|reduce)\w*\b',text,re.I):
        direction = 'Cut'
    elif re.search(r'\b(hike|raise|increase)\w*\b',text,re.I):
        direction = 'Hike'
    else:
        return None
    if abs(value) < 25:
        return None
    above = abs(value)>25 or re.search(r'(more than|above|exceed\w*|>)',text,re.I)
    return {direction:'>25' if above else '25'}


def suggest(query, source, docs):
    text = query['text']
    reported = query.get('published_at') or source.get('published_at')
    reference = utc(reported).date() if reported else None
    grouped = defaultdict(list)
    for doc in docs:
        grouped[doc['event_ticker']].append(doc)
    events, exceptions, reasons, flags = {}, {}, [], []
    cpi = bool(CPI.search(text))
    fed = bool(FED.search(text) and DECISION.search(text) and not EXCLUDE.search(text))
    political = bool(POLITICS.search(text))
    topics = [name for condition,name in [(cpi,'CPI'),(fed,'Fed'),(political,'Chính phủ')] if condition]
    value, unit = number_and_unit(text)
    if source.get('kind') == 'rss_headline':
        flags.append('Giờ RSS chưa xác minh')
    if len(topics)>1:
        flags.append('Nhiều sự kiện')
    ambiguous = bool(re.search(r'more hikes|hikes could follow|signals more|next year',text,re.I))
    if len({MONTHS[m[0].lower()] for m in MONTH.finditer(text)})>1 or len(NUMBER.findall(text))>1:
        ambiguous = True
    if ambiguous:
        flags.append('Nhiều kỳ hoặc số liệu')
        reasons.append('Cần tách các kỳ hoặc số liệu trước khi chọn điều kiện cụ thể.')
    if unit and INCOMPATIBLE.search(text):
        flags.append('Kiểm tra dấu so sánh')
        reasons.append('Cần kiểm tra điều kiện lớn hơn và trường hợp bằng ngưỡng.')
    other_terms = re.sub(r'\bcore (?:cpi|inflation)', '', text, flags=re.I)
    core_only = cpi and not CPI.search(other_terms) and not re.search(r'headline|all items',text,re.I)
    if core_only:
        flags.append('CPI lõi')
        reasons.append('CPI lõi có thể khác chỉ số toàn phần của hợp đồng.')
    for kind, enabled in [('KXCPI',cpi),('KXFED',fed)]:
        if not enabled:
            continue
        # A month next to a CPI phrase belongs to CPI in mixed-topic headlines.
        context = text
        if cpi and fed:
            parts = re.split(r'[,;:.!?—]|\band\b', text, flags=re.I)
            topic = CPI if kind=='KXCPI' else FED
            context = next((p for p in parts if topic.search(p)),text)
        period, origin = period_from_text(context,kind,reference,grouped)
        if period is None:
            flags.append(origin)
            reasons.append('Thiếu căn cứ xác định kỳ từ văn bản và thời điểm nguồn.')
            continue
        family = 'Fed' if kind=='KXFED' else 'CPI'
        reasons.append(f'{family} {period:%m/%Y} · {origin[0].lower()+origin[1:]}.')
        if origin!='Kỳ nêu trong tin':
            flags.append('Kỳ suy từ ngữ cảnh')
        if kind=='KXCPI':
            if core_only:
                continue
            annual, monthly = bool(YEARLY.search(context)), bool(MONTHLY.search(context))
            series = {'KXCPI','KXCPIYOY'}
            if annual != monthly:
                series = {'KXCPIYOY'} if annual else {'KXCPI'}
                reasons.append('Chỉ số theo năm.' if annual else 'Chỉ số theo tháng.')
            elif unit=='%':
                flags.append('Chưa tách tháng và năm')
                reasons.append('Cần kiểm tra mức thay đổi theo tháng hay theo năm.')
        else:
            series = {'KXFED','KXFEDDECISION'}
        for event, rows in grouped.items():
            first = rows[0]
            group = first['series']
            if group not in series or contract_period(first)!=period:
                continue
            events[event] = 1
            if ambiguous or len(topics)>1 or 'Kiểm tra dấu so sánh' in flags:
                continue
            if group=='KXFEDDECISION':
                target = decision_strike(context,value,unit)
                if target:
                    for d in rows:
                        if d['condition'].get('custom_strike')==target:
                            exceptions[d['_id']] = 2
            elif group=='KXFED':
                if re.search(r'target range|upper bound|top of the .*range',context,re.I):
                    if re.search(r'\d+\s+to\s+\d+(?:-\d/\d|\.\d+)?\s*(?:%|percent)',context,re.I):
                        events[event] = 2
                    elif unit=='%' and GREATER.search(context):
                        mark_threshold(rows, value, exceptions)
            elif unit=='%' and len(series)==1:
                if GREATER.search(context):
                    mark_threshold(rows, value, exceptions)
                else:
                    events[event] = 2
    if political:
        reasons.append('Đóng cửa chính phủ hoặc H.R. 5371. Cần đối chiếu mốc OPM trước khi chọn số ngày.')
        flags.append('Điều kiện OPM')
        if reference is None:
            flags.append('Thiếu kỳ tham chiếu')
        for event,rows in grouped.items():
            if rows[0]['series']=='KXGOVSHUTLENGTH' and reference and any(
                utc(d['open_at']).date() <= reference <= utc(d['close_at']).date() for d in rows):
                events[event]=1
    if value is not None:
        reasons.append(f'Số liệu nhận diện được {value} {unit}.')
        flags.append('Có số liệu')
    if not topics:
        reasons.append('Nội dung nằm ngoài phạm vi CPI Mỹ, quyết định lãi suất Fed và thời lượng đóng cửa.')
    if topics and not events:
        reasons.append('Chưa tìm được hợp đồng đúng kỳ trong catalog của lượt này.')
    if exceptions:
        reasons.append('Điểm 2 riêng cho ' + ', '.join(k.split('@')[0] for k in exceptions) + '.')
    unknown = bool(ambiguous or core_only or {'Thiếu kỳ tham chiếu', 'Kiểm tra dấu so sánh',
                                             'Chưa tách tháng và năm'}.intersection(flags))
    return dict(events=events, exceptions=exceptions, note=' '.join(reasons), evidence=text,
                coverage='unknown' if unknown else 'pool', topics=topics,
                flags=list(dict.fromkeys(flags)), reported=reported,
                publisher=source.get('publisher') or 'Nguồn chính thức', url=source.get('url'))


def mark_threshold(rows, value, exceptions):
    for doc in rows:
        condition = doc['condition']
        if condition.get('strike_type')=='greater' and Decimal(str(condition.get('floor_strike','NaN')))==value:
            exceptions[doc['_id']] = 2


def select_queue(queries, hints, rankings, corpus, seed):
    """Prioritize uncertain cases, then audit a random sample across remaining sources."""
    rng = random.Random(seed)
    buckets = defaultdict(list)
    for q in queries:
        key = q['_id']
        hint = hints[key]
        firsts = {corpus[hits[0]]['event_ticker'] for hits in rankings[key].values() if hits}
        uncertainty = (12 * (hint['coverage']=='unknown') + 10 * ('Có số liệu' in hint['flags'])
                       + 6 * ('Nhiều sự kiện' in hint['flags']) + len(firsts))
        if q['track']=='B_reread_diagnostic':
            bucket = 'reread'
        elif len(hint['topics'])>1:
            bucket = 'mixed'
        else:
            bucket = next(iter(hint['topics']),'other')
        buckets[bucket].append((uncertainty,rng.random(),q))
    selected, sources = [], set()
    def add(q,reason):
        group = q.get('duplicate_group') or q['source_id']
        if group not in sources:
            selected.append(q['_id'])
            sources.add(group)
            hints[q['_id']]['selection'] = reason
    for bucket,limit in [('mixed',3),('CPI',4),('Fed',5),('Chính phủ',3),('other',3)]:
        target = len(selected)+limit
        for _,_,q in sorted(buckets[bucket],reverse=True):
            if len(selected)>=target:
                break
            add(q, 'Ưu tiên soát' if bucket!='other' else 'Kiểm tra ngoài phạm vi')
    for bucket,limit in [('reread',3),('all',24)]:
        options = [item[-1] for item in buckets[bucket]] if bucket!='all' else list(queries)
        rng.shuffle(options)
        target = min(len(selected)+limit,24)
        for q in options:
            if len(selected)>=target:
                break
            add(q,'Mẫu ngẫu nhiên')
    return selected
