import math
import unittest

from benchmark import pool_for, review_record
from evaluate import agreement, ndcg, score, summarize


class MetricTests(unittest.TestCase):
    def setUp(self):
        self.grades = {'a': 2, 'b': 2, 'c': 1, 'd': 0}
        self.events = {'a':'macro', 'b':'macro', 'c':'other', 'd':'other', 'e':'new'}

    def test_hand_calculated_multiple_answers(self):
        hits = ['c', 'd', 'b']
        result = score(hits, self.grades, 'direct', self.events, True, displayed=[])
        self.assertAlmostEqual(result['ndcg3'], 2.5 / (3 + 3 / math.log2(3) + .5))
        self.assertEqual(result['hit3'], 1)
        self.assertEqual(result['display_hit3'], 0)
        self.assertEqual(result['recall30'], .5)
        self.assertEqual(result['event_hit3'], 1)

    def test_unknown_pair_never_becomes_zero(self):
        self.assertIsNone(ndcg(['e'], self.grades, 3))
        self.assertIsNone(ndcg([], {'d': 0}, 3))
        self.assertEqual(score([], {}, 'unknown', self.events), {})
        result = score(['e','c'], self.grades, 'direct', self.events)
        self.assertIsNone(result['hit3'])
        self.assertNotIn('recall30',result)
        self.assertEqual(result['recall30_known'], 0)

    def test_empty_and_no_match_denominators(self):
        self.assertEqual(ndcg([],self.grades,3), 0)
        self.assertEqual(score([], self.grades,'direct',self.events)['hit3'], 0)
        self.assertIsNone(score(['d'],{'d':0},'no_match',self.events)['false_show'])
        self.assertEqual(score(['d'],{'d':0},'no_match',self.events,displayed=[])['false_show'], 0)
        self.assertEqual(score(['d'],{'d':0},'no_match',self.events,displayed=['d'])['false_show'], 1)
        with self.assertRaises(ValueError):
            score([], {}, 'no_match', self.events, displayed=['d'])

    def test_deduplicate_events_before_cutoff(self):
        docs = {'1':'x','2':'x','3':'y','4':'z'}
        result = score(list(docs), {'1':0,'2':0,'3':0,'4':1},'related_only',docs)
        self.assertEqual(result['event_hit3'],1)
        self.assertNotIn('hit3',result)

    def test_cluster_average_and_missing_metrics(self):
        rows = [dict(metrics={'x':v},group=g,top10=1,judged=int(v is not None),returned=1)
                for v,g in [(1,'a'),(1,'a'),(0,'b'),(None,'c')]]
        summary = summarize(rows)
        self.assertEqual(summary['metrics']['x']['n'],3)
        self.assertAlmostEqual(summary['metrics']['x']['mean'],2/3)
        self.assertEqual(summary['metrics']['x']['cluster_mean'],.5)
        self.assertEqual(summary['judged_at_10'],.75)

    def test_kappa_uses_only_shared_judgments(self):
        first = {'a':0,'b':2,'c':1}
        self.assertEqual(agreement(first, first)['weighted_kappa'],1)
        self.assertEqual(agreement(first,{'a':2,'b':0})['weighted_kappa'],-1)
        self.assertIsNone(agreement(first,{'a':0})['weighted_kappa'])
        self.assertIsNone(agreement(first,{})['exact'])


class AnnotationTests(unittest.TestCase):
    def setUp(self):
        self.q = dict(_id='q',text='Fed may pause')
        self.docs = {str(i):dict(event_ticker=str(i//5),series='s') for i in range(100)}
        self.record = dict(complete=True, note='Fed', evidence='pause', coverage='pool',
                           events={'0':1}, exceptions={'0':2})

    def check(self):
        return review_record(self.record,self.q,['0','1'],self.docs,list(self.docs))

    def test_pool_dedup_determinism_and_extra_candidates(self):
        ranks = {'a':list(self.docs)[:10],'b':list(self.docs)[5:15]}
        args = (self.q,list(self.docs),ranks,self.docs,{'77':1})
        pool, size = pool_for(*args)
        self.assertEqual(size,15)
        self.assertEqual(len(pool),len(set(pool)))
        self.assertIn('77',pool)
        self.assertEqual(pool,pool_for(*args)[0])
        self.assertTrue(set(ranks['a']+ranks['b']) <= set(pool))

    def test_optional_note(self):
        self.record.pop('note')
        self.assertEqual(self.check()['0'], 2)
        self.record.update(note='',coverage='unknown')
        self.assertIsNone(self.check())
        self.record.update(coverage='snapshot',events={str(i):0 for i in range(20)},exceptions={})
        self.assertEqual(set(self.check().values()), {0})

    def test_event_grade_exception_and_unjudged(self):
        grades = self.check()
        self.assertEqual(grades['0'],2)
        self.assertEqual(grades['1'],1)
        self.assertNotIn('5',grades)

    def test_unverified_negative_invalid_grades_and_missing_evidence(self):
        for change in [dict(events={}),dict(exceptions={'0':False}),dict(exceptions={'100':1}),
                       dict(coverage='snapshot'),dict(evidence='missing'),
                       dict(events={'0':0},exceptions={})]:
            original = self.record
            self.record = dict(original,**change)
            with self.assertRaises(ValueError):
                self.check()
            self.record = original
        self.record['coverage']='unknown'
        self.assertIsNone(self.check())
