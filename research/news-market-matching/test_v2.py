import unittest
from datetime import timedelta
from collections import Counter

from build import utc
from v2_build import articles, market_rows, refine_market, TOPICS
from v2_review import boost, conflict, hints, queue, terms, validate
from v2_time import contemporaneous


class TestV2(unittest.TestCase):
    def setUp(self):
        self.at='2026-12-14T22:00:00Z'
        self.page=dict(file='1.gz',venue='Polymarket',observed_at=self.at)
        self.market=dict(id='abc',question='Will Bitcoin hit $120,000?',active=True,closed=False,
                         acceptingOrders=True,startDate='2026-11-10T00:00:00Z',endDate='2027-01-01T00:00:00Z',
                         description='Closing price above threshold.')
        self.q=dict(text='Bitcoin in December',topic='Crypto',secondary=[],pool=['a','b'])
        self.docs={k:dict(title='Bitcoin in December',event='Bitcoin',event_ticker=k,topic=topic,secondary=[])
                   for k,topic in zip('abc',['Finance','Crypto','Weather'])}

    def test_open_at_observation_and_at_cutoff(self):
        for changes in [{},{'closed':True},{'active':False},{'acceptingOrders':False},
                        {'endDate':self.at},{'startDate':'2027-01-01T00:00:00Z'}]:
            event=dict(id='e',title='Bitcoin in December',markets=[dict(self.market,**changes)])
            docs=list(market_rows(self.page,[event],utc(self.at)))
            self.assertEqual(len(docs),int(not changes))
            if docs:
                self.assertEqual(docs[0]['_id'],'P:abc')

    def test_normalization(self):
        d=dict(ticker='K:KXCS2GAME-26',topic='Sports',event='Team A v. Team B',secondary=[])
        refine_market(d)
        self.assertEqual((d['topic'],d['subtopic']),('Esports','Counter-Strike'))
        self.assertEqual(d['secondary'],['Sports'])

    def test_feed_excludes_future_and_invalid_links(self):
        page=dict(url='https://example.test/',topic='Crypto',observed_at=self.at)
        body='<rss><item><title>Bitcoin in December and the outlook for 2027</title><link>{}</link><pubDate>{}</pubDate></item></rss>'
        for url,date,n in [('https://news.test/a',self.at,1),('javascript:bad',self.at,0),
                           ('https://news.test/a','2026-12-15T03:00:00Z',0)]:
            self.assertEqual(len(list(articles(page,body.format(url,date).encode(),utc(self.at)))),n)

    def test_capture_must_precede_news(self):
        t=utc(self.at)
        self.assertFalse(contemporaneous(t,t,t+timedelta(seconds=1)))
        self.assertTrue(contemporaneous(t,t-timedelta(minutes=5),t))
        self.assertFalse(contemporaneous(t,t-timedelta(seconds=301),t))

    def test_secondary_boost_is_not_exclusion(self):
        self.assertEqual(boost(['a','b','c'],self.q,self.docs),['b','a','c'])
        self.assertEqual(boost([],self.q,self.docs),[])

    def test_no_silent_positive_or_silent_negative(self):
        row=dict(grades={'a':2},scope='pool',evidence='Bitcoin',note='explicit',complete=False)
        self.assertIsNone(validate(self.q,row,self.docs))
        row['complete']=True
        self.assertEqual(validate(self.q,row,self.docs),{'a':2,'b':0})
        for change in [dict(grades={}),dict(grades={'a':True}),dict(grades={'z':2}),
                       dict(evidence='invented'),dict(scope='snapshot',grades={})]:
            with self.assertRaises(ValueError):
                validate(self.q,dict(row,**change),self.docs)
        self.assertIsNone(validate(self.q,dict(row,scope='unknown'),self.docs))
        self.assertEqual(validate(self.q,dict(row,grades={},scope='snapshot',confirmedEmpty=True),
                                  self.docs),dict.fromkeys('abc',0))

    def test_optional_note(self):
        row=dict(complete=True,scope='pool',grades={'a':1},evidence='Bitcoin')
        self.assertEqual(validate(self.q,row,self.docs),{'a':1,'b':0})
        row.update(note='',scope='unknown')
        self.assertIsNone(validate(self.q,row,self.docs))
        row.update(scope='snapshot',confirmedEmpty=True,grades={})
        self.assertEqual(validate(self.q,row,self.docs),dict.fromkeys('abc',0))

    def test_conflict_and_suggestion(self):
        words={k:terms(d['title']) for k,d in self.docs.items()}
        result=hints(self.q,{'B':['a','b','c']},self.docs,words,Counter(w for s in words.values() for w in s))
        self.assertEqual(set(result['clues']),{'b'})
        self.assertEqual(set(result['pool']),set('abc'))
        for x,y in [('UN secretary general','NATO secretary general'),('Bitcoin 2026','Bitcoin 2027'),
                    ('Bank of Japan','Bank of England'),('rate cut 25 bps','rate cut 50 bps')]:
            self.assertTrue(conflict(dict(self.q,text=x),dict(self.docs['b'],title=y)))

    def test_balanced_repeatable_queue(self):
        qs=[dict(_id=t+str(i),topic=t,disagreement=i%8,strength=i) for t in TOPICS for i in range(100)]
        first=queue(qs)
        self.assertEqual(first,queue(qs))
        self.assertEqual(len(set(first)),240)
        self.assertEqual(Counter(q['topic'] for q in qs if q['_id'] in first),dict.fromkeys(TOPICS,20))
