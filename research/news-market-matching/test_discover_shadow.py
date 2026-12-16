from contextlib import redirect_stdout
from io import StringIO
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import patch

import numpy as np

from benchmark import save_lines
from collect import write_json
from discover_shadow import Matcher
from entity_rank import Engine
from v3_holdout import assess, duplicate, rank, select, sha, signature


def payload():
    return dict(text='BTC price at $150K by June 2027',sentAt=1000000,
                markets=[dict(ticker='b',title='Bitcoin price $150,000 June 2027',closeAt='1970-01-01T00:16:41Z'),
                         dict(ticker='a',title='ETH price in 2026',closeAt='2099-01-01T00:00:00Z')])


class ShadowTest(unittest.TestCase):
    def test_stale_or_missing(self):
        matcher = Matcher(None,lambda:1000)
        for request in [None,{},dict(payload(),sentAt=0),dict(payload(),text=''),dict(payload(),markets=[{}])]:
            with self.assertRaises(ValueError):
                matcher.match(request)
        self.assertEqual(matcher.match(dict(payload(),markets=[]))['method'],'empty')

    def test_fallback_and_expiration(self):
        def fail(_):
            raise RuntimeError('No model')
        clock = iter([1000,1001])
        result = Matcher(fail,lambda:next(clock)).match(payload())
        self.assertEqual(result['method'],'weighted_bm25')
        self.assertEqual(result['rawTickers'],['a'])
        self.assertEqual(result['tickers'],[])
        self.assertEqual(result['mode'],'abstain')
        self.assertIn('no_shared_entity',result['warnings'][0])
        self.assertIn('unverified_date',result['warnings'][0])
        self.assertEqual(Matcher(None,lambda:1000).match(payload())['tickers'][0],'b')

    def test_success_and_public_cache(self):
        batches = []
        def encode(texts):
            batches.append(len(texts))
            return np.ones((len(texts),2),dtype=np.float32)
        matcher = Matcher(encode,lambda:1000)
        request = payload()
        result = matcher.match(request)
        self.assertEqual(result['method'],'weighted_only')
        self.assertEqual(result['warnings'][result['rawTickers'].index('b')],[])
        self.assertNotIn(request['text'],matcher.cache)
        self.assertEqual(matcher.match(request),result)
        request['markets'][0]['title']+=' revised'
        matcher.match(request)
        self.assertEqual(batches,[3,1,2])


class SplitTest(unittest.TestCase):
    def test_duplicate(self):
        def sig(text):
            return signature(dict(text=text))
        self.assertTrue(duplicate(sig('Oracle reports quarterly earnings'),sig('Oracle reports quarterly earnings!')))
        self.assertFalse(duplicate(sig('Bitcoin rallies'),sig('Bitcoin drops')))

    def test_locked_rank_and_strata(self):
        docs = {k:dict(title=t,text='',event_ticker=k) for k,t in [('a','Solana'),('b','Bitcoin')]}
        engine = Engine(docs)
        dense = [dict(doc_id=k,score=1.) for k in docs]
        ranks = rank(engine,'BTC',dense)
        for method,order in ranks.items():
            self.assertEqual(order,engine.rank('BTC',dense)['ranks'][method])
        questions = [dict(_id=str(i),topic='Crypto') for i in range(4)]
        orders = {q['_id']:ranks for q in questions}
        lock = dict(seed=20261215,per_topic=2,depth=10)
        pool,groups,n = select(questions,orders,docs,set(),lock)
        self.assertEqual(n,4)
        self.assertEqual(set(groups.values()),{'random','disagreement'})
        self.assertTrue(all(set(q['pool'])==set(docs) and not q['clues'] for q in pool))
        with self.assertRaises(ValueError):
            select(questions,orders,docs,{'b'},lock)

    def test_blind_scoring(self):
        with TemporaryDirectory() as tmp, patch('v3_holdout.check_lock'), redirect_stdout(StringIO()):
            root = Path(tmp)
            folder = root/'review'
            folder.mkdir()
            write_json(root/'lock.json',{})
            keys = ['a','b','c','d']
            save_lines(folder/'corpus.jsonl',[dict(_id=k) for k in keys])
            save_lines(folder/'pool.jsonl',[dict(_id=k,text='BTC',pool=keys) for k in keys])
            write_json(folder/'ranks.json',{k:dict(BG=keys,weighted_only=keys[::-1]) for k in keys})
            write_json(folder/'strata.json',dict(a='random',b='random',c='disagreement',d='disagreement'))
            files = {p.name:sha(p) for p in folder.iterdir()}
            write_json(folder/'manifest.json',dict(version='test',lock=sha(root/'lock.json'),checksums=files))
            export = root/'export.json'
            write_json(export,dict(mode='v3-blind',version='test',records=dict(
                a=dict(complete=True,scope='pool',grades={'d':2},evidence='BTC'),
                b=dict(complete=True,scope='unknown'),
                c=dict(complete=True,scope='snapshot',grades={},confirmedEmpty=True))))
            groups = assess(root,export)['strata']
            self.assertEqual(groups['random']['ndcg3'],dict(BG=0,weighted_only=1))
            self.assertEqual(groups['random']['scored'],1)
            self.assertEqual(groups['disagreement']['statuses'],dict(no_match=1,pending=1))
            self.assertNotIn('ndcg3',groups['disagreement'])
            write_json(folder/'ranks.json',{})
            with self.assertRaises(ValueError):
                assess(root,export)
