from app.admin_metrics import mae, qwk


def test_mae():
    assert mae([], []) is None
    assert mae([6, 7], [6.5, 6]) == 0.75


def test_qwk_perfect_and_bad():
    a = [5, 5.5, 6, 6.5, 7, 7.5]
    assert qwk(a, a) == 1.0
    assert qwk(a, list(reversed(a))) < 0  # обратный порядок — хуже случайного
    assert qwk([6], [6]) is None
    assert qwk([6, 6], [6, 6]) is None  # нет разброса


def test_qwk_close_better_than_far():
    a = [5, 5.5, 6, 6.5, 7, 7.5, 8]
    close = [x + 0.5 for x in a]
    far = [x + 2 for x in a]
    assert qwk(a, close) > qwk(a, far)
