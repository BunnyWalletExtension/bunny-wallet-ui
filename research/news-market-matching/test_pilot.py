import csv
import json
import unittest
from datetime import timedelta

from build import DATA, MAX_AGE, active, available, digest, in_window, load, utc
from collect import embed_text, pages


class CollectionTests(unittest.TestCase):
    def test_cursor(self):
        urls = []
        def request(url):
            urls.append(url)
            return json.dumps(dict(markets=[], cursor='abc+/' if len(urls) == 1 else '')).encode()
        self.assertEqual(len(list(pages('KXCPI','/markets',request))), 2)
        self.assertIn('cursor=abc%2B%2F',urls[1])

    def test_repeated_cursor(self):
        with self.assertRaisesRegex(ValueError, 'cursor'):
            list(pages('KXCPI','/markets',lambda _: b'{"cursor":"a","markets":[]}'))

    def test_wrong_author(self):
        row = dict(canonical_url='https://x.com/a/status/1', author_handle='a')
        data = dict(url=row['canonical_url'], author_url='https://x.com/b', html='<p lang="en">Test</p>')
        with self.assertRaises(ValueError):
            embed_text(row, data)

    def test_timestamp(self):
        self.assertEqual(utc('2026-10-01T00:00:00.54321Z'),utc('2026-10-01T07:00:00.543210+07:00'))
        with self.assertRaises(ValueError):
            utc('2026-12-01T10:00:00')

    def test_market_boundaries(self):
        doc = dict(created_at='2026-10-01T00:00:00Z', open_at='2026-10-01T01:00:00Z',
                   close_at='2026-10-01T10:00:00Z', review_flags=[])
        t = utc(doc['open_at'])
        state = dict(observed_at=doc['open_at'], settled_at=None, status='active')
        self.assertTrue(active(doc,state,t))
        self.assertFalse(available(doc,t-timedelta(seconds=1)))
        self.assertFalse(in_window(doc,state,utc(doc['close_at'])))
        self.assertFalse(active(doc,dict(state,settled_at=doc['open_at']),t))
        self.assertFalse(active(doc,dict(state,status='inactive'),t))
        self.assertFalse(active(doc,dict(state,observed_at=doc['close_at']),t))
        self.assertFalse(active(doc,state,t+timedelta(seconds=MAX_AGE+1)))
        self.assertFalse(active(dict(doc,review_flags=['check']),state,t))


def rows(name):
    return [json.loads(line) for line in (DATA/name).read_text().splitlines()]


@unittest.skipUnless((DATA/'manifest.json').exists(), 'Build pilot first')
class PilotTests(unittest.TestCase):
    def test_checksums(self):
        summary = load(DATA/'manifest.json')
        for path,sha in summary['output_sha256'].items():
            self.assertEqual(digest((DATA/path).read_bytes()), sha)
        for record in summary['captures']:
            self.assertEqual(digest((DATA/record['index']).read_bytes()),record['sha256'])

    def test_audit(self):
        with (DATA/'pilot-readiness.csv').open() as f:
            audit = list(csv.DictReader(f))
        self.assertEqual(len(audit),15)
        self.assertEqual(sum(int(r['original_open'])>0 for r in audit),9)
        for r in audit:
            self.assertNotIn('window_mismatch',r['missing_reason'])
            self.assertEqual(r['eligible_B'],'False')
            self.assertGreaterEqual(int(r['expanded_event_open']),int(r['original_open']))
        for src in rows('sources.jsonl'):
            if src['kind'] == 'x':
                self.assertNotIn('text',src)

    def test_references_and_as_of(self):
        docs = rows('corpus.jsonl')
        corpus = {d['_id']:d for d in docs}
        self.assertEqual(len(docs),len(corpus))
        for doc in docs:
            self.assertTrue({'result','status','expiration_value','settlement_ts','last_price_dollars'}.isdisjoint(doc))
        snapshots = rows('snapshots.jsonl')
        lookup = {s['snapshot_id']:s for s in snapshots}
        self.assertEqual(len(lookup),len(snapshots))
        for snap in snapshots:
            ids = set(snap['doc_ids'])
            self.assertEqual(len({corpus[k]['ticker'] for k in ids}),len(snap['doc_ids']))
            if snap['kind']=='observed':
                at = utc(snap['observed_at'])
                valid = {s['doc_id'] for s in snap['states'] if active(corpus[s['doc_id']],s,at)}
                self.assertEqual(ids,valid if snap['complete_and_fresh'] else set())
            else:
                self.assertFalse(snap['eligible_B'])
                at = utc(snap['as_of'])
                self.assertTrue(all(available(corpus[k],at) and not corpus[k]['review_flags'] for k in ids))

        sources = {s['source_id']:s for s in rows('sources.jsonl')}
        queries = rows('queries.jsonl') + rows('reread.jsonl')
        self.assertEqual(len({q['_id'] for q in queries}),len(queries))
        for q in queries:
            src = sources[q['source_id']]
            snap = lookup[q['snapshot_id']]
            self.assertTrue(q['text'])
            self.assertTrue({'candidate_event_tickers','event_id','editorial_note'}.isdisjoint(q))
            if src['kind']=='rss_headline':
                self.assertIsNone(q['published_at'])
                self.assertGreaterEqual(utc(q['as_of']),utc(src['fetched_at']))
            if q['track']=='B_reread_diagnostic':
                self.assertEqual(snap['kind'],'observed')
                self.assertEqual(q['as_of'],snap['observed_at'])
                self.assertGreaterEqual(utc(q['as_of']),utc(src['fetched_at']))
            else:
                self.assertEqual(q['as_of'],snap['as_of'])
