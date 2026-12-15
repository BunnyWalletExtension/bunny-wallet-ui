"""Ranking metrics. A missing judgment never implies grade zero."""
import math
from collections import Counter, defaultdict
from statistics import mean


def dcg(grades):
    return sum((2**grade - 1) / math.log2(i + 2) for i, grade in enumerate(grades))


def ndcg(hits, grades, depth):
    ideal = dcg(sorted(grades.values(), reverse=True)[:depth])
    if not ideal or any(doc not in grades for doc in hits[:depth]):
        return None
    return dcg([grades[d] for d in hits[:depth]]) / ideal


def score(hits, grades, status, events, exhaustive=False, displayed=None):
    """hits and displayed contain doc_ids. displayed=None means no serving policy was evaluated."""
    if status == 'unknown':
        return {}
    direct = {d for d, grade in grades.items() if grade == 2}
    relevant_events = {events[d] for d, grade in grades.items() if grade > 0}
    if displayed is not None and not set(displayed).issubset(hits):
        raise ValueError('Display includes non-retrieved documents')
    if status == 'no_match':
        return dict(false_show=None if displayed is None else int(bool(displayed)))
    distinct_events = list(dict.fromkeys(events[d] for d in hits))
    result = dict(ndcg3=ndcg(hits, grades, 3), ndcg10=ndcg(hits, grades, 10),
                  event_hit3=int(bool(relevant_events.intersection(distinct_events[:3]))))
    if direct:
        result['direct_ndcg3'] = result['ndcg3']
        for k in (3, 30):
            found = bool(direct.intersection(hits[:k]))
            known = exhaustive or all(d in grades for d in hits[:k])
            result[f'hit{k}'] = int(found) if found or known else None
        result['recall30_known'] = len(direct.intersection(hits[:30])) / len(direct)
        if exhaustive:
            result['recall30'] = result['recall30_known']
        if displayed is not None:
            result['display_hit3'] = int(bool(direct.intersection(displayed[:3])))
    elif displayed is not None:
        result['show_related_only'] = int(bool(displayed))
    return result


def summarize(rows):
    samples = defaultdict(list)
    by_group = defaultdict(lambda: defaultdict(list))
    for row in rows:
        for metric, value in row['metrics'].items():
            if value is not None:
                samples[metric].append(value)
                by_group[metric][row['group']].append(value)
    summary = {}
    for metric, values in samples.items():
        groups = by_group[metric]
        summary[metric] = dict(mean=mean(values), n=len(values), clusters=len(groups),
                               cluster_mean=mean(mean(v) for v in groups.values()))
    retrieved = sum(r['top10'] for r in rows)
    judged = sum(r['judged'] for r in rows)
    return dict(metrics=summary, judged_at_10=judged/retrieved if retrieved else None,
                judged_pairs=judged, returned_pairs=retrieved,
                empty=sum(row['returned'] == 0 for row in rows))


def agreement(first, second):
    """Linearly weighted Cohen's kappa over pairs graded by both reviewers."""
    keys = first.keys() & second.keys()
    if not keys:
        return dict(pairs=0, exact=None, weighted_kappa=None)
    a = Counter(first[k] for k in keys)
    b = Counter(second[k] for k in keys)
    observed = sum(abs(first[k] - second[k]) for k in keys) / len(keys)
    expected = sum(abs(i-j)*a[i]*b[j] for i in a for j in b) / len(keys)**2
    return dict(pairs=len(keys), exact=sum(first[k] == second[k] for k in keys)/len(keys),
                weighted_kappa=1-observed/expected if expected else None)
