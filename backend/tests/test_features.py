import pytest

from app.scoring import features as F
from app.scoring.lexical import cefr_level, lexical_features, mtld
from app.scoring.rounding import ielts_overall, round_half


def W(spec):
    """'word@start-end ...' -> words."""
    out = []
    for item in spec.split():
        w, t = item.split("@")
        s, e = t.split("-")
        out.append({"word": w, "start": float(s), "end": float(e)})
    return out


def test_pauses_and_rates():
    words = W("I@0.5-0.7 think@0.8-1.1 um@2.0-2.3 reading@3.5-3.9 is@4.0-4.1 great@4.2-4.6")
    f = F.fluency_features(words, part=1)
    assert f.words == 6
    assert f.start_latency == 0.5
    assert f.pauses_05 == 2  # 1.1->2.0 (0.9) и 2.3->3.5 (1.2)
    assert f.pauses_1 == 1 and f.pauses_1_mean == 1.2
    assert f.longest_pause == 1.2
    assert f.wpm == pytest.approx(6 / 4.1 * 60, abs=0.1)
    assert f.articulation_wpm > f.wpm  # без пауз темп всегда выше
    assert f.fillers == 1 and f.filler_words == ["um"]


def test_fillers_like_and_multiword():
    toks = "i like books and like you know it is sort of hard i mean really".split()
    pos = F.filler_positions(toks)
    got = [toks[i] for i in pos]
    assert got == ["like", "you", "sort", "i"]  # «I like books» — не паразит


def test_repetitions():
    assert F.count_repetitions("i i think the main the main reason".split()) == 2
    assert F.count_repetitions("i i i".split()) == 2
    assert F.count_repetitions("no repeats here".split()) == 0
    assert F.count_repetitions("i um i think".split()) == 1  # паразит между повторами не мешает


def test_empty_answer():
    f = F.fluency_features([], part=2, duration=12.0)
    assert f.words == 0 and f.start_latency == 12.0


def test_aggregate_weighted():
    a = F.fluency_features(W("a@0-0.5 b@0.5-1.0"), 1)
    b = F.fluency_features(W("c@0-1 d@3-4"), 3)
    agg = F.aggregate_fluency([a, b])
    assert agg["total_words"] == 4 and agg["pauses_1"] == 1
    assert agg["wpm"] == pytest.approx(4 / (5 / 60), abs=0.1)


def test_mtld():
    assert mtld([]) == 0
    repetitive = ("the cat the cat the cat " * 10).split()
    diverse = "alpha beta gamma delta epsilon zeta eta theta iota kappa lambda mu nu xi omicron pi rho sigma".split()
    assert mtld(diverse) > mtld(repetitive)


def test_cefr_lookup_and_ratio():
    assert cefr_level("the") == "A1"
    assert cefr_level("children") == "A1"  # неправильная форма
    assert cefr_level("studies") is not None  # -ies -> -y
    lx = lexical_features("the economy is fundamentally sustainable".split())
    assert 0 < lx["b2plus_ratio"] <= 1
    assert lx["cefr_coverage"] > 0.5


@pytest.mark.parametrize(
    "bands,expected",
    [
        ((6, 6, 6, 7), 6.5),  # 6.25 -> 6.5
        ((7, 7, 7, 6), 7.0),  # 6.75 -> 7.0
        ((6, 6, 6, 6.5), 6.0),  # 6.125 -> 6.0
        ((6.5, 6.5, 6.5, 7), 6.5),  # 6.625 -> 6.5
        ((6.5, 7, 7, 7), 7.0),  # 6.875 -> 7.0
        ((5, 5.5, 5.5, 6), 5.5),  # 5.5
        ((9, 9, 9, 9), 9.0),
        ((0, 0, 0, 0.5), 0.0),
    ],
)
def test_ielts_overall(bands, expected):
    assert ielts_overall(*bands) == expected


def test_round_half():
    assert round_half(6.24) == 6.0
    assert round_half(6.25) == 6.5
    assert round_half(6.74) == 6.5
    assert round_half(6.75) == 7.0
    assert round_half(9.7) == 9.0 and round_half(-1) == 0.0
