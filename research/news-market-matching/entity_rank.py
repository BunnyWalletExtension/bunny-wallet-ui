"""Stage 4 candidate generation and interpretable reranking. No annotation inputs."""
from collections import Counter, defaultdict
from heapq import nsmallest
from math import log1p

from entity_signals import extract, time_match, amount_match
from retrieve import BM25, BRANCH_DEPTH, document_text, rrf, tokens

# Multipliers on RRF scores. No tuning against the 120 submitted labels.
WEIGHTS = dict(entity=.07, event=.085, time=.08, number=.07, interaction=.055)
TERM_BOOST = dict(asset=.24, team=.24, org=.19, person=.19, location=.06,
                  name=.10, league=.14, index=.20, product=.20)
ALIAS_WEIGHT = .28
# Cumulative ablation followed by leave-one-out runs with the remaining logic held fixed.
STAGES = ('BG','surface','canonical','weighted','event','time','number','full')
REMOVE = ('no_entity','no_weight','no_event','no_time','no_number')
METHODS4 = STAGES + REMOVE + ('weighted_only',)


def similarity(a,b):
    return len(a&b)/len(a) if a else 0.


def compare(query,document):
    common=query.entities & document.entities
    conflict=False
    # Avoid treating missing or extra participants as contradictions.
    for kind in ('asset','team','index','product'):
        group=kind+':'
        left={v for v in query.entities if v.startswith(group)}
        right={v for v in document.entities if v.startswith(group)}
        if left and right and left.isdisjoint(right):
            conflict=True
    event=similarity(query.events,document.events)
    if query.events and document.events and not event:
        event=-.55
    return dict(surface=similarity(query.surface,document.surface),
                entity=similarity(query.entities,document.entities),
                event=event, time=time_match(query.dates,document.dates),
                number=amount_match(query.amounts,document.amounts),
                shared=sorted(common), predicates=sorted(query.events & document.events),
                conflict=conflict)


def adjustments(signals,method):
    if method in ('BG','weighted_only'):
        return {}
    f=signals
    if method=='surface':
        return {'surface':WEIGHTS['entity']*f['surface']}
    active=STAGES.index(method) if method in STAGES else 7
    result={}
    if method!='no_entity':
        result['entity']=WEIGHTS['entity']*f['entity']
    if active>=4 and method!='no_event':
        result['event']=WEIGHTS['event']*f['event']
    if active>=5 and method!='no_time':
        result['time']=WEIGHTS['time']*f['time']
    if active>=6 and method!='no_number':
        result['number']=WEIGHTS['number']*f['number']
    if active>=7 and method!='no_entity':
        # Reward joint evidence only if the time constraints are compatible.
        joint=f['entity']*f['event'] if method!='no_event' else 0.
        if method!='no_time' and f['time']<0:
            joint=min(0.,joint)
        if f['conflict']:
            joint=-1.
        result['interaction']=WEIGHTS['interaction']*joint
    return result


class Engine:
    def __init__(self,corpus):
        self.docs=corpus
        self.ids=sorted(corpus)
        texts={k:document_text(corpus[k]) for k in self.ids}
        self.signals={k:extract(v) for k,v in texts.items()}
        self.index=BM25(self.ids,{k:Counter(tokens(t)) for k,t in texts.items()})
        self.aliases=defaultdict(list)
        for doc_id,features in self.signals.items():
            for entity in features.entities:
                self.aliases[entity].append(doc_id)

    def lexical(self,text,features):
        base=defaultdict(float)
        bonus=defaultdict(float)
        weights={}
        for entity in sorted(features.entities):
            kind,name=entity.split(':',1)
            # Divide phrase boost over the component words instead of paying it for each.
            parts=tokens(name)
            for term in parts:
                if term not in {'the','of','a','and','in','for'}:
                    weights[term]=max(weights.get(term,0),TERM_BOOST[kind]/len(parts))
        for term in dict.fromkeys(tokens(text)):
            hits=self.index.postings.get(term,())
            if not hits:
                continue
            idf=log1p((self.index.n-len(hits)+.5)/(len(hits)+.5))
            for k,part in hits:
                base[k]+=idf*part
                if term in weights:
                    bonus[k]+=idf*part*weights[term]
        for entity in sorted(features.entities):
            docs=self.aliases.get(entity,())
            kind=entity.split(':')[0]
            # One binary BM25-like posting per canonical entity, with capped IDF.
            idf=min(6.,log1p((self.index.n-len(docs)+.5)/(len(docs)+.5)))
            for k in docs:
                bonus[k]+=ALIAS_WEIGHT*idf*(TERM_BOOST[kind]/.2)
        def top(scores):
            order=nsmallest(BRANCH_DEPTH,scores,key=lambda k:(-scores[k],k))
            return [dict(doc_id=k,score=scores[k]) for k in order]
        original=top(base)
        for k,value in bonus.items():
            base[k]+=value
        return original,top(base)

    def rank(self,text,dense,explain_method='full'):
        """Dense hits must be Granite top 50 from this same snapshot."""
        query=extract(text)
        original,weighted=self.lexical(text,query)
        base=rrf(original,dense)
        revised=rrf(weighted,dense)
        signals={k:compare(query,self.signals[k]) for k in {h['doc_id'] for h in base+revised}}
        rows={}
        for method in METHODS4:
            candidates=base if method in ('BG','surface','canonical','no_weight','no_entity') else revised
            scores=[]
            for hit in candidates:
                key=hit['doc_id']
                delta=adjustments(signals[key],method)
                value=hit['score']*(1+sum(delta.values()))
                scores.append(dict(doc_id=key,score=value,rrf=hit['score'],branches=hit['branches'],changes=delta))
            rows[method]=sorted(scores,key=lambda h:(-h['score'],h['doc_id']))
        explain=[]
        for hit in rows[explain_method][:3]:
            key=hit['doc_id']
            explain.append(dict(**hit,title=self.docs[key]['title'],signals=signals[key],
                                parsed=self.signals[key].describe()))
        return dict(query=query.describe(),top3=explain,
                    ranks={name:[row['doc_id'] for row in hits] for name,hits in rows.items()})
