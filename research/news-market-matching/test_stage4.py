import unittest

from entity_rank import Engine, METHODS4, adjustments, compare
from entity_signals import amount_match, extract, time_match
from retrieve import rrf
from stage4_eval import common_keys, compare as paired


class SignalTest(unittest.TestCase):
    def test_alias(self):
        a, b = extract("BTC and U.S. stocks"), extract("Bitcoin and US stocks")
        self.assertEqual(a.entities, b.entities)
        self.assertNotEqual(a.surface, b.surface)
        self.assertFalse(extract('help us plan for tomorrow').entities)
        self.assertEqual(extract("Fed's decision").entities, extract('Federal Reserve').entities)
        self.assertNotEqual(extract('FOMC').entities, extract('Fed').entities)

    def test_recognize_new_name(self):
        self.assertIn('name:fernando alonso', extract('Will Fernando Alonso win?').entities)
        self.assertEqual(extract('Real Madrid').entities, {'team:real madrid'})

    def test_threshold(self):
        a = extract('BTC price $150k by June 2027')
        b = extract('Bitcoin at 150,000 USD by June 30, 2027')
        self.assertEqual(a.amounts, {('usd','150000')})
        self.assertEqual(amount_match(a.amounts,b.amounts), 1)
        self.assertLess(amount_match(a.amounts,extract('$100K').amounts), 0)
        self.assertEqual(amount_match(a.amounts,extract('3%').amounts), 0)
        self.assertEqual(extract('$1.5 billion').amounts, extract('USD 1500M').amounts)

    def test_policy_rates(self):
        a = extract('The Fed cuts rates by 25bps')
        b = extract('A 0.25 percentage point rate cut')
        self.assertEqual(a.amounts,b.amounts)
        self.assertNotEqual(a.amounts,extract('0.25%').amounts)
        self.assertEqual(a.events & b.events, {'policy_rate'})
        self.assertNotEqual(extract('80°F').amounts,extract('80°C').amounts)

    def test_time(self):
        a = extract('June 30th, 2027').dates
        self.assertEqual(a, extract('2027-06-30').dates)
        self.assertEqual(time_match(a,extract('June 2027').dates),2/3)
        self.assertEqual(time_match(a,extract('2027').dates),1/3)
        self.assertLess(time_match(a,extract('July 2027').dates),0)
        self.assertFalse(extract('prices may hit $2027').dates)
        self.assertFalse(extract('2027-02-29').dates)
        self.assertEqual(time_match(a,extract('tomorrow').dates),0)

    def test_contradictions(self):
        query = extract('BTC price June 2027')
        neutral = compare(query,extract('trading update'))
        self.assertFalse(neutral['conflict'])
        other = compare(query,extract('Ethereum price June 2027'))
        self.assertTrue(other['conflict'])
        self.assertLess(adjustments(other,'full')['interaction'],0)
        stale = compare(query,extract('BTC price 2025'))
        self.assertEqual(adjustments(stale,'full')['interaction'],0)
        self.assertGreater(adjustments(stale,'no_time')['interaction'],0)
        self.assertLess(compare(query,extract('Bitcoin sales'))['event'],0)


class RankingTest(unittest.TestCase):
    def setUp(self):
        docs = {'a':'ETH price in 2027','b':'Bitcoin price June 2027','c':'Unrelated'}
        self.engine = Engine({k:dict(title=text,text='') for k,text in docs.items()})
        self.dense = [dict(doc_id=k,score=1.) for k in docs]

    def test_alias_retrieval(self):
        original, revised = self.engine.lexical('BTC',extract('BTC'))
        self.assertEqual(original,[])
        self.assertEqual([r['doc_id'] for r in revised],['b'])

    def test_baseline_and_explain(self):
        text = 'BTC price June 2027'
        result = self.engine.rank(text,self.dense,'weighted_only')
        old = rrf(self.engine.index.search(text),self.dense)
        self.assertEqual(result['ranks']['BG'],[r['doc_id'] for r in old])
        self.assertEqual(result['ranks']['weighted_only'],[r['doc_id'] for r in result['top3']])
        self.assertTrue(all(not h['changes'] for h in result['top3']))
        self.assertEqual(result['ranks'],self.engine.rank(text,self.dense)['ranks'])
        self.assertEqual(tuple(result['ranks']),METHODS4)
        hit = self.engine.rank(text,self.dense)['top3'][0]
        self.assertAlmostEqual(hit['score'],hit['rrf']*(1+sum(hit['changes'].values())))
        self.assertEqual(hit['doc_id'],'b')

    def test_no_signal(self):
        ranks = self.engine.rank('latest news',self.dense)['ranks']
        self.assertTrue(all(r==ranks['BG'] for r in ranks.values()))

    def test_judgment_coverage(self):
        ranks = {'q':{'ranks':{name:['a','b','c','d'] for name in METHODS4}}}
        ranks['q']['ranks']['full'] = ['a','b','d','c']
        labels = {'q':dict(a=2,b=1,c=0)}
        self.assertEqual(common_keys(ranks,labels,3),[])
        self.assertEqual(common_keys(ranks,labels,2),['q'])

    def test_paired(self):
        result = paired([1.,0.,.5],[.5,0.,1.])
        self.assertEqual([result[k] for k in ('wins','ties','losses','delta')],[1,1,1,0])
        self.assertEqual(paired([1.,.5],[1.,.5])['high'],0)
