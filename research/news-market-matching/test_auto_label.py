import unittest

from auto_label import number_and_unit, select_queue, suggest


def contract(series, ticker, **condition):
    event = series+'-26DEC'
    return dict(series=series, event_ticker=event, _id=event+'-'+ticker,
                close_at='2026-12-09T19:00:00Z', condition=condition)


class Suggestions(unittest.TestCase):
    def setUp(self):
        self.docs = [
            contract('KXFED','T4',strike_type='greater',floor_strike=4.0),
            contract('KXFEDDECISION','H25',custom_strike={'Hike':'25'}),
            contract('KXFEDDECISION','C26',custom_strike={'Cut':'>25'}),
            contract('KXCPI','T0.2',strike_type='greater',floor_strike=0.2),
            contract('KXCPIYOY','T3.7',strike_type='greater',floor_strike=3.7),
            contract('KXCPIYOY','T3.8',strike_type='greater',floor_strike=3.8),
        ]

    def hint(self, text, **source):
        return suggest({'text':text},source,self.docs)

    def test_fraction_and_range_have_different_units(self):
        text = 'Fed decided to raise the target range by 1/4 percentage point to 4 to 4-1/4 percent.'
        self.assertEqual(number_and_unit(text),(25,'bps'))
        h = self.hint(text,published_at='2026-12-09T18:00:00Z')
        self.assertEqual(h['exceptions'],{'KXFEDDECISION-26DEC-H25':2})
        self.assertEqual(h['events']['KXFED-26DEC'],2)
        self.assertEqual(h['evidence'],text)
        self.assertNotIn('complete',h)

    def test_exact_cpi_and_comparison_have_different_scope(self):
        exact = self.hint('December 2026 CPI inflation was 3.7% year over year.')
        self.assertEqual(exact['events'],{'KXCPIYOY-26DEC':2})
        h = self.hint('December 2026 annual CPI above 3.7%?')
        self.assertEqual(h['events'],{'KXCPIYOY-26DEC':1})
        self.assertEqual(h['exceptions'],{'KXCPIYOY-26DEC-T3.7':2})
        self.assertEqual(self.hint('December 2026 monthly CPI above 0.2%?')['exceptions'],
                         {'KXCPI-26DEC-T0.2':2})

    def test_ambiguous_text_is_flagged(self):
        for text in ['December 2026 core CPI above 3.7%?', 'Fed meeting in December 2026 and January 2027',
                     'Fed rate cut of at least 25 bps in December 2026', 'Fed rate decision',
                     'December 2026 CPI up 3.7%', 'December 2026 annual CPI >= 3.7%']:
            with self.subTest(text=text):
                h = self.hint(text)
                self.assertEqual(h['coverage'],'unknown')
                self.assertFalse(h['exceptions'])
                self.assertNotIn(2,h['events'].values())

    def test_hard_negatives_and_snapshot_limits(self):
        for text in ['European Central Bank cuts rates in December 2026',
                     'Fed discount rate decisions for December 2026',
                     'December 2025 annual CPI above 3.7%?']:
            self.assertFalse(self.hint(text)['events'])
        h = suggest({'text':'December 2026 Fed rate hike of 25 bps'}, {}, self.docs[3:])
        self.assertFalse(h['events'] or h['exceptions'])

    def test_custom_strike_and_direction(self):
        h = self.hint('December 2026 Fed rate cut exceeding a quarter point')
        self.assertEqual(h['exceptions'],{'KXFEDDECISION-26DEC-C26':2})
        h = self.hint('Is the upper bound of the Fed funds range above 4% in December 2026?')
        self.assertEqual(h['exceptions'],{'KXFED-26DEC-T4':2})

    def test_queue_reproducible_and_deduplicates_sources(self):
        queries = [dict(_id=str(i),source_id=str(i),duplicate_group=str(i//2),
                        track='A_diagnostic' if i%2 else 'B_reread_diagnostic') for i in range(60)]
        rankings = {q['_id']:{} for q in queries}
        hints = {q['_id']:self.hint('December 2026 Fed rate decision') for q in queries}
        args = queries, hints, rankings, {}, 42
        queue = select_queue(*args)
        self.assertEqual(queue,select_queue(*args))
        self.assertEqual(len(queue),24)
        self.assertEqual(len({int(k)//2 for k in queue}),24)
        self.assertTrue(any(hints[k]['selection']=='Mẫu ngẫu nhiên' for k in queue))
