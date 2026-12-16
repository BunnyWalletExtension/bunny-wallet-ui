import unittest

from abstention import decide, evidence, inspect_candidates, pair
from abstention_eval import measure, observation


def screen(text,*markets):
    docs = {str(i):dict(title=title,text='',event_ticker='E'+str(i)) for i,title in enumerate(markets)}
    return decide(inspect_candidates(text,list(docs),docs))


class PolicyTests(unittest.TestCase):
    def test_explicit_alias_and_threshold(self):
        result = screen('BTC price at $150K by June 2027',
                        'Will Bitcoin hit $150,000 by June 30, 2027?',
                        'Will BTC hit $100K by June 30, 2027?', 'Dota 2 map winner')
        self.assertEqual(result['mode'],'direct')
        self.assertEqual(result['tickers'],['0'])
        self.assertEqual(result['events'],[])

    def test_policy_rates(self):
        q = 'Fed raises rates 25 bps in December 2026'
        self.assertEqual(screen(q,'Federal Reserve rate hike by 0.25 percentage points in December 2026')['mode'],'direct')
        for market in ['Fed rate hike by 25 bps in January 2027','ECB rate hike 25 bps December 2026',
                       'Fed rate hike 0.25% December 2026']:
            self.assertEqual(screen(q,market)['mode'],'abstain',market)

    def test_context_has_no_orderable_ticker(self):
        for q in ['BTC price forecast','Bitcoin price at $120K by June 2027']:
            result = screen(q,'Will Bitcoin hit $150K by June 2027?')
            self.assertEqual(result['mode'],'event')
            self.assertEqual(result['events'],['E0'])
            self.assertEqual(result['tickers'],[])
        self.assertEqual(screen('CPI in November','US CPI above 3% in November 2026?')['mode'],'event')

    def test_mismatch_even_with_high_cosine(self):
        cases = [
            ('Core CPI in November','Headline CPI in November'),
            ('US YoY CPI 3% in March','US MoM CPI 3% in March'),
            ('US inflation June 2027','UK inflation June 2027'),
            ('Arsenal beat Manchester City','Arsenal vs Manchester United'),
            ('Canada and India reach trade deal','US and India reach trade deal'),
            ('BTC price by June 2027','Will ETH hit $50,000 by June 2027?'),
            ('Bitcoin price June 2027','Bitcoin price in July 2027'),
            ('Oracle quarterly earnings','Oracle announces bankruptcy'),
            ('BTC price at $150K by June 2027','Dota 2 total maps December 2026'),
        ]
        for q,d in cases:
            with self.subTest(q=q,d=d):
                self.assertEqual(pair(evidence(q),evidence(d),cosine=.99)[0],0)

    def test_no_data_or_no_event_identifier(self):
        self.assertEqual(decide([])['reason'],'no_candidates')
        self.assertEqual(decide([('a',None,5,False,'needs_period')])['mode'],'abstain')
        self.assertEqual(screen('How to make a sandwich','Will the Fed cut rates?')['mode'],'abstain')

    def test_go_past_three_deduplicate_and_limit(self):
        entries = [('bad','e',0,False,'entity')]*3 + [
            (key,event,5,True,'matched') for key,event in zip('abcde','11234')]
        self.assertEqual(decide(entries)['tickers'],['a','c','d'])
        events = decide([(k,e,4,False,'needs_period') for k,e,*_ in entries[3:]])
        self.assertEqual(events['events'],['1','2','3'])
        self.assertEqual(events['tickers'],[])

    def test_no_implicit_negative_labels(self):
        text = 'Bitcoin price at $150K by June 2027'
        docs = {'a':dict(title=text,text='',event_ticker='evt')}
        def row(grades):
            return observation(dict(_id='q',topic='Crypto',text=text),['a'],docs,grades,'dev')
        stats,_ = measure([row(None)])
        self.assertEqual(stats['unknown'],1)
        self.assertIsNone(stats['false_show_rate'])
        self.assertEqual(stats['tickers'],0)
        stats,_ = measure([row({'a':0})])
        self.assertEqual(stats['false_show_rate'],1)
        self.assertEqual(stats['negative_subsets'],0)
        docs['b'] = dict(title='Other',text='',event_ticker='other')
        stats,_ = measure([row({'b':2})])
        self.assertEqual(stats['filtered_unresolved'],1)
        self.assertEqual(stats['unjudged_tickers'],1)
        self.assertEqual(stats['negative_subsets'],0)
