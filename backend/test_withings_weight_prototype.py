import unittest
from decimal import Decimal

from withings_weight_prototype import fetch_weights, WithingsSyncError


def weigh(group, date, kg_g=72500, modified=None, **extra):
    return dict(grpid=group, date=date, modified=modified or date, category=1,
                measures=[dict(type=1, value=kg_g, unit=-3)]) | extra


def page(*groups, more=0, offset=0):
    return dict(status=0, body=dict(measuregrps=list(groups), more=more, offset=offset))


class WeightPrototypeTest(unittest.TestCase):
    def request(self, *pages):
        answers = iter(pages)
        self.calls = []
        def transport(url, params):
            self.calls.append((url, params))
            return next(answers)
        return transport

    def test_old_then_recent_over_two_pages(self):
        transport = self.request(page(weigh(1, 100), more=1, offset=99), page(weigh(2, 190)))
        weights, cursor = fetch_weights(transport, start=50, end=200)
        self.assertEqual([w.measured_at for w in weights], [100, 190])
        self.assertEqual(weights[-1].kg, Decimal("72.500"))
        self.assertEqual(cursor, 190)
        self.assertEqual(self.calls[0][0], "https://wbsapi.withings.net/measure")
        self.assertEqual(self.calls[0][1]["meastypes"], "1")
        self.assertEqual(self.calls[1][1]["offset"], 99)

    def test_incremental_replaces_revision_and_deduplicates_overlap(self):
        first = weigh(12, 100, modified=192)
        revised = weigh(12, 100, 72000, modified=193)
        weights, cursor = fetch_weights(self.request(page(first, revised, revised)), cursor=192)
        self.assertEqual(len(weights), 1)
        self.assertEqual(weights[0].kg, Decimal("72"))
        self.assertEqual(cursor, 193)
        self.assertEqual(self.calls[0][1]["lastupdate"], 191)
        self.assertNotIn("startdate", self.calls[0][1])

    def test_excludes_goal_ambiguous_weight_and_other_measure_type(self):
        wrong = weigh(14, 190, measures=[dict(type=6, value=16000, unit=-3)])
        weights, cursor = fetch_weights(self.request(page(weigh(12, 150, category=2),
                   weigh(13, 180, attrib=1), wrong)), cursor=100)
        self.assertEqual((weights, cursor), ((), 100))

    def test_invalid_last_page_has_no_partial_batch(self):
        with self.assertRaises(WithingsSyncError):
            fetch_weights(self.request(page(weigh(14, 110), more=1, offset=9), {"status": 401}), cursor=100)

    def test_repeating_pagination_does_not_loop(self):
        with self.assertRaisesRegex(WithingsSyncError, "Repeated"):
            fetch_weights(self.request(page(more=1, offset=9), page(more=1, offset=9)), cursor=100)

    def test_invalid_measure_error_does_not_leak_value(self):
        with self.assertRaisesRegex(WithingsSyncError, "^Invalid weight$"):
            fetch_weights(self.request(page(weigh(15, 121, measures=[
                dict(type=1, value="sensitive", unit=-3)]))), cursor=100)

    def test_historical_correction_does_not_change_timestamp(self):
        weights, cursor = fetch_weights(self.request(page(weigh(1, 10, modified=500))), cursor=499)
        self.assertEqual((weights[0].measured_at, cursor), (10, 500))

    def test_unchanged_cursor_on_empty_api_response(self):
        self.assertEqual(fetch_weights(self.request(page()), cursor=99), ((), 99))
