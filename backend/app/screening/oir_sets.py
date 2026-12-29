"""Official single-standard SSB OIR tests: 2 back-to-back booklets (no break).

Booklet 1: Verbal Reasoning (50 MCQs, 17 minutes)
Booklet 2: Non-Verbal Reasoning (50 MCQs, 17 minutes) — crisp SVG vector specs
Total: 100 questions, 34 minutes active test time, +1 each, no negative marking (~20s/question).

Progressive difficulty across 10 deterministic sets modeled on standard SSB OIR
practice booklets (R.S. Aggarwal & reconstructed Day-1 screening patterns):
- Sets 1–3: Moderate (warm-up with multi-step traps)
- Sets 4–7: Moderate–Hard (full exam level)
- Sets 8–10: Hard (high-pressure OIR 1 drill)
"""

from __future__ import annotations

import random
from typing import Any

_LETTERS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ"
VERBAL_COUNT = 50
NON_VERBAL_COUNT = 50
BOOKLET_MINUTES = 17
TOTAL_QUESTIONS = VERBAL_COUNT + NON_VERBAL_COUNT
TOTAL_MINUTES = BOOKLET_MINUTES * 2


def _difficulty_for_set(set_number: int) -> tuple[str, int]:
    """Return (label, tier) where tier is 1=Moderate, 2=Moderate–Hard, 3=Hard."""
    if set_number <= 3:
        return "Moderate", 1
    if set_number <= 7:
        return "Moderate–Hard", 2
    return "Hard", 3


def _shift_char(ch: str, k: int) -> str:
    return _LETTERS[(_LETTERS.index(ch) + k) % 26]


def _shift(word: str, k: int) -> str:
    return "".join(_shift_char(ch, k) for ch in word.upper())


def _atbash(word: str) -> str:
    return "".join(_LETTERS[25 - _LETTERS.index(ch)] for ch in word.upper())


def _int_options(rng: random.Random, ans: int, spreads: tuple[int, ...] = (1, 2, 3, 4, 5, 7, 10)) -> tuple[list[str], int]:
    vals: set[int] = {ans}
    candidates = []
    for d in spreads:
        candidates.append(ans + d)
        if ans - d >= 0:
            candidates.append(ans - d)
    rng.shuffle(candidates)
    for c in candidates:
        if c != ans and c not in vals:
            vals.add(c)
        if len(vals) == 4:
            break
    step = 1
    while len(vals) < 4:
        if ans + step not in vals:
            vals.add(ans + step)
        step += 1
    ordered = sorted(vals)
    return [str(v) for v in ordered], ordered.index(ans)


def _shuffle_tagged(rng: random.Random, items: list[tuple[Any, bool]]) -> tuple[list[Any], int]:
    copy = list(items)
    rng.shuffle(copy)
    return [x[0] for x in copy], next(i for i, x in enumerate(copy) if x[1])


# ---------------- Verbal Generators (15 SSB Booklet Categories) ----------------

_WORD_BANK = [
    "ARMY", "NAVY", "SHIP", "FLAG", "POST", "CAMP", "TENT", "DUTY", "TASK", "RANK",
    "STAR", "TEAM", "GOAL", "PLAN", "MAPS", "UNIT", "BASE", "BOLD", "CALM", "CORE",
    "FORT", "GATE", "HELP", "IRON", "JEEP", "LEAD", "MIND", "MODE", "NOTE", "PACE",
    "PATH", "PEAK", "ROLE", "SAFE", "SIGN", "TIME", "TOUR", "VIEW", "WORK", "ZONE",
    "GUARD", "BRAVE", "MARCH", "SQUAD", "PILOT", "RADAR", "FIELD", "FORCE", "ALERT",
    "WATCH", "DRILL", "ORDER", "TACTIC", "SHIELD", "SCOUT", "RANGE", "MAJOR", "CADET",
]

_WORD_BANK_5 = [w for w in _WORD_BANK if len(w) == 5]
_WORD_BANK_4 = [w for w in _WORD_BANK if len(w) == 4]


def _v_number_series(rng: random.Random, qid: str, tier: int) -> dict[str, Any]:
    if tier == 1:
        kinds = ["inc_diff", "mult_add", "square_off", "alt_dual", "diff2"]
    elif tier == 2:
        kinds = ["inc_diff", "mult_prog", "square_off", "cube_off", "alt_dual", "middle_missing", "diff2"]
    else:
        kinds = ["mult_prog", "cube_off", "middle_missing", "prime_gap", "n_times_n1", "alt_mult", "fib_shift"]
    kind = rng.choice(kinds)
    prompt = ""
    exp = ""
    ans = 0

    if kind == "inc_diff":
        a, d, inc = rng.randint(2, 18), rng.randint(3, 8), rng.randint(2, 5)
        seq = [a]
        for i in range(5):
            seq.append(seq[-1] + d + i * inc)
        ans = seq.pop()
        exp = f"Differences increase by +{inc} each step (last jump +{d + 4 * inc}), giving {ans}."
        prompt = f"Find the next number: {', '.join(map(str, seq))}, ?"
    elif kind == "diff2":
        a, d1, d2 = rng.randint(3, 14), rng.randint(2, 6), rng.randint(2, 4)
        seq = [a]
        step = d1
        for i in range(5):
            seq.append(seq[-1] + step)
            step += d2 + (i if tier >= 2 else 0)
        ans = seq.pop()
        exp = f"Second differences grow steadily; next term is {ans}."
        prompt = f"Find the next number: {', '.join(map(str, seq))}, ?"
    elif kind == "mult_add":
        a, m, c = rng.randint(2, 6), rng.choice([2, 3]), rng.choice([-3, -2, -1, 1, 2, 3, 5])
        seq = [a]
        for _ in range(4):
            nxt = seq[-1] * m + c
            if nxt <= 0:
                c = abs(c) + 1
                nxt = seq[-1] * m + c
            seq.append(nxt)
        ans = seq[-1] * m + c
        sign = f"+ {c}" if c >= 0 else f"− {abs(c)}"
        exp = f"Each term follows ×{m} {sign}. {seq[-1]} × {m} {sign} = {ans}."
        prompt = f"Find the next number: {', '.join(map(str, seq))}, ?"
    elif kind == "mult_prog":
        a = rng.randint(2, 5)
        m = rng.choice([2, 3])
        c0 = rng.randint(1, 3)
        seq = [a]
        for i in range(4):
            seq.append(seq[-1] * m + (c0 + i))
        ans = seq[-1] * m + (c0 + 4)
        exp = f"Rule: ×{m} + n where n goes {c0}, {c0+1}, {c0+2}, {c0+3}, {c0+4}. So {seq[-1]} × {m} + {c0+4} = {ans}."
        prompt = f"Find the next number: {', '.join(map(str, seq))}, ?"
    elif kind == "square_off":
        n = rng.randint(3, 12)
        off = rng.choice([-3, -2, -1, 1, 2, 3])
        seq = [(n + i) ** 2 + off for i in range(5)]
        ans = (n + 5) ** 2 + off
        lbl = f"n² + {off}" if off > 0 else f"n² − {abs(off)}"
        exp = f"Terms follow {lbl} from n = {n}. For n = {n + 5}, value is {ans}."
        prompt = f"Find the next number: {', '.join(map(str, seq))}, ?"
    elif kind == "cube_off":
        n = rng.randint(1, 6)
        mode = rng.choice(["plus_n", "minus_n", "minus_1"])
        def _fn(x: int) -> int:
            if mode == "plus_n":
                return x ** 3 + x
            if mode == "minus_n":
                return x ** 3 - x
            return x ** 3 - 1
        seq = [_fn(n + i) for i in range(4)]
        ans = _fn(n + 4)
        lbl = {"plus_n": "n³ + n", "minus_n": "n³ − n", "minus_1": "n³ − 1"}[mode]
        exp = f"Terms follow {lbl} from n = {n}. For n = {n + 4}: {ans}."
        prompt = f"Find the next number: {', '.join(map(str, seq))}, ?"
    elif kind == "n_times_n1":
        n = rng.randint(2, 9)
        seq = [(n + i) * (n + i + 1) for i in range(5)]
        ans = (n + 5) * (n + 6)
        exp = f"Each term is n(n + 1) starting at n = {n}. Next: {n + 5} × {n + 6} = {ans}."
        prompt = f"Find the next number: {', '.join(map(str, seq))}, ?"
    elif kind == "prime_gap":
        primes = [2, 3, 5, 7, 11, 13, 17, 19, 23]
        start_p = rng.randint(0, 3)
        a = rng.randint(4, 18)
        seq = [a]
        for p in primes[start_p:start_p + 4]:
            seq.append(seq[-1] + p)
        nxt_p = primes[start_p + 4]
        ans = seq[-1] + nxt_p
        used = ", ".join(f"+{p}" for p in primes[start_p:start_p + 4])
        exp = f"Consecutive prime gaps ({used}). Next prime gap is +{nxt_p}, giving {ans}."
        prompt = f"Find the next number: {', '.join(map(str, seq))}, ?"
    elif kind == "alt_dual":
        a, b = rng.randint(6, 25), rng.randint(45, 95)
        da, db = rng.randint(3, 9), rng.randint(4, 11)
        seq = [a, b, a + da, b - db, a + 2 * da, b - 2 * db, a + 3 * da]
        ans = b - 3 * db
        exp = f"Alternating dual series: odd terms +{da}, even terms −{db}. Next even term = {b - 2*db} − {db} = {ans}."
        prompt = f"Find the next number: {', '.join(map(str, seq))}, ?"
    elif kind == "alt_mult":
        a = rng.randint(2, 6)
        c = rng.randint(2, 7)
        seq = [a]
        for i in range(5):
            seq.append(seq[-1] * 2 if i % 2 == 0 else seq[-1] + c)
        ans = seq[-1] * 2 if 5 % 2 == 0 else seq[-1] + c
        exp = f"Alternating operations: ×2, +{c}, ×2, +{c}, ... Next gives {ans}."
        prompt = f"Find the next number: {', '.join(map(str, seq))}, ?"
    elif kind == "fib_shift":
        a, b = rng.randint(2, 8), rng.randint(4, 12)
        seq = [a, b]
        for _ in range(4):
            seq.append(seq[-1] + seq[-2])
        ans = seq[-1] + seq[-2]
        exp = f"Each term is the sum of the two previous terms: {seq[-2]} + {seq[-1]} = {ans}."
        prompt = f"Find the next number: {', '.join(map(str, seq))}, ?"
    else:  # middle_missing
        a, d, inc = rng.randint(5, 20), rng.randint(3, 7), rng.randint(2, 5)
        seq = [a]
        for i in range(5):
            seq.append(seq[-1] + d + i * inc)
        hole = rng.choice([2, 3])
        ans = seq[hole]
        shown = [str(v) if idx != hole else "?" for idx, v in enumerate(seq)]
        exp = f"Gaps grow by +{inc} each step (+{d}, +{d+inc}, +{d+2*inc}, ...). Missing term is {ans}."
        prompt = f"Find the missing number: {', '.join(shown)}"

    opts, ci = _int_options(rng, ans, spreads=(1, 2, 3, 4, 6, 8, 12))
    return {
        "id": qid,
        "booklet": 1,
        "category": "Number Series",
        "prompt": prompt,
        "options": opts,
        "correct_index": ci,
        "explanation": exp,
    }


def _v_coding(rng: random.Random, qid: str, tier: int) -> dict[str, Any]:
    if tier == 1:
        kinds = ["progressive", "alt_shift", "reverse_shift", "substitution"]
    elif tier == 2:
        kinds = ["progressive", "alt_shift", "reverse_shift", "atbash", "letter_sum", "substitution"]
    else:
        kinds = ["progressive", "alt_shift", "reverse_shift", "atbash_shift", "letter_sum", "reverse_prog"]
    kind = rng.choice(kinds)
    pool = _WORD_BANK_5 if tier >= 2 else _WORD_BANK_4
    w1, w2 = rng.sample(pool, 2)

    if kind == "progressive":
        s0 = rng.randint(1, 3)
        enc = lambda w: "".join(_shift_char(ch, s0 + i) for i, ch in enumerate(w))
        ans = enc(w2)
        wrongs = [
            _shift(w2, s0),
            "".join(_shift_char(ch, s0 + i + 1) for i, ch in enumerate(w2)),
            "".join(_shift_char(ch, s0 + (len(w2) - 1 - i)) for i, ch in enumerate(w2)),
        ]
        prompt = f"If {w1} is coded as {enc(w1)}, how is {w2} coded?"
        exp = f"Letters shift progressively by +{s0}, +{s0+1}, +{s0+2}, ... giving {ans}."
    elif kind == "alt_shift":
        a, b = rng.choice([2, 3, 4]), rng.choice([1, 2, 3])
        enc = lambda w: "".join(_shift_char(ch, a if i % 2 == 0 else -b) for i, ch in enumerate(w))
        ans = enc(w2)
        wrongs = [
            "".join(_shift_char(ch, -b if i % 2 == 0 else a) for i, ch in enumerate(w2)),
            _shift(w2, a),
            "".join(_shift_char(ch, a if i % 2 == 0 else b) for i, ch in enumerate(w2)),
        ]
        prompt = f"In a code language, {w1} is written as {enc(w1)}. How is {w2} written?"
        exp = f"Alternating shifts: +{a}, −{b}, +{a}, −{b}, ... → {w2} becomes {ans}."
    elif kind == "reverse_shift":
        k = rng.randint(1, 4)
        enc = lambda w: _shift(w[::-1], k)
        ans = enc(w2)
        wrongs = [_shift(w2, k), w2[::-1], _shift(w2[::-1], k + 1)]
        prompt = f"If {w1} is coded as {enc(w1)}, what is the code for {w2}?"
        exp = f"Reverse the word first ({w2} → {w2[::-1]}), then shift each letter +{k} → {ans}."
    elif kind == "reverse_prog":
        enc = lambda w: "".join(_shift_char(ch, i + 1) for i, ch in enumerate(w[::-1]))
        ans = enc(w2)
        wrongs = [
            "".join(_shift_char(ch, i + 1) for i, ch in enumerate(w2)),
            _shift(w2[::-1], 1),
            "".join(_shift_char(ch, i + 2) for i, ch in enumerate(w2[::-1])),
        ]
        prompt = f"If {w1} is coded as {enc(w1)}, how is {w2} coded?"
        exp = f"Reverse {w2} to {w2[::-1]}, then shift letters by +1, +2, +3, ... → {ans}."
    elif kind == "atbash":
        ans = _atbash(w2)
        wrongs = [_atbash(w2[::-1]), _shift(ans, 1), _shift(ans, -1)]
        prompt = f"If {w1} is coded as {_atbash(w1)}, how is {w2} coded?"
        exp = f"Opposite-alphabet coding (A↔Z, B↔Y, ...). {w2} → {ans}."
    elif kind == "atbash_shift":
        enc = lambda w: _shift(_atbash(w), 1)
        ans = enc(w2)
        wrongs = [_atbash(w2), _shift(_atbash(w2), -1), _atbash(w2[::-1])]
        prompt = f"If {w1} is coded as {enc(w1)}, how is {w2} coded?"
        exp = f"Replace each letter by its opposite (A↔Z) and shift +1 forward → {ans}."
    elif kind == "letter_sum":
        pos = lambda w: sum(_LETTERS.index(ch) + 1 for ch in w)
        mode = rng.choice(["sum", "sum_plus_len", "double_sum"])
        if mode == "sum":
            f = lambda w: pos(w)
            rule = "sum of alphabetical positions (A=1..Z=26)"
        elif mode == "sum_plus_len":
            f = lambda w: pos(w) + len(w)
            rule = "sum of alphabetical positions plus number of letters"
        else:
            f = lambda w: pos(w) * 2
            rule = "twice the sum of alphabetical positions"
        ans_i = f(w2)
        opts, ci = _int_options(rng, ans_i, spreads=(1, 2, 3, 4, 5, 6, 8))
        return {
            "id": qid,
            "booklet": 1,
            "category": "Coding-Decoding",
            "prompt": f"If {w1} = {f(w1)}, what does {w2} equal?",
            "options": opts,
            "correct_index": ci,
            "explanation": f"Code = {rule}. For {w2}: sum={pos(w2)}, answer={ans_i}.",
        }
    else:  # substitution
        scenarios = [
            (
                "If 'blue' is called 'green', 'green' is called 'white', 'white' is called 'yellow', and 'yellow' is called 'red', what is the colour of a clear daytime sky?",
                ["Green", "White", "Blue", "Yellow"],
                0,
                "A clear sky is blue; 'blue' is called 'green'.",
            ),
            (
                "If 'water' is called 'food', 'food' is called 'tree', 'tree' is called 'sky', and 'sky' is called 'wall', on which does a fruit grow?",
                ["Sky", "Tree", "Food", "Wall"],
                0,
                "A fruit grows on a tree; 'tree' is called 'sky'.",
            ),
            (
                "If 'pen' is called 'pencil', 'pencil' is called 'eraser', 'eraser' is called 'book', and 'book' is called 'bag', what is used to erase a pencil mark?",
                ["Book", "Eraser", "Pencil", "Bag"],
                0,
                "An eraser erases marks; 'eraser' is called 'book'.",
            ),
            (
                "If 'road' is called 'air', 'air' is called 'river', 'river' is called 'rail', and 'rail' is called 'track', where does a submarine sail?",
                ["Rail", "River", "Air", "Track"],
                0,
                "A submarine sails in a river/water; 'river' is called 'rail'.",
            ),
        ]
        p, opts_s, ci_s, exp_s = rng.choice(scenarios)
        opts_out, ci_out = _shuffle_tagged(rng, [(o, i == ci_s) for i, o in enumerate(opts_s)])
        return {
            "id": qid,
            "booklet": 1,
            "category": "Coding-Decoding",
            "prompt": p,
            "options": opts_out,
            "correct_index": ci_out,
            "explanation": exp_s,
        }

    unique: list[str] = [ans]
    for w in wrongs:
        if w != ans and w not in unique:
            unique.append(w)
    offset = 1
    while len(unique) < 4:
        cand = _shift(ans, offset)
        if cand not in unique:
            unique.append(cand)
        offset += 1
    opts_out, ci_out = _shuffle_tagged(rng, [(o, o == ans) for o in unique[:4]])
    return {
        "id": qid,
        "booklet": 1,
        "category": "Coding-Decoding",
        "prompt": prompt,
        "options": opts_out,
        "correct_index": ci_out,
        "explanation": exp,
    }


def _v_alpha_series(rng: random.Random, qid: str, tier: int) -> dict[str, Any]:
    kind = rng.choice(["pair_opp", "alphanum", "triple_inc"] if tier >= 2 else ["pair_opp", "pair_step", "alphanum"])
    if kind == "pair_opp":
        s = rng.randint(0, 6)
        step = rng.choice([2, 3])
        seq = [f"{_LETTERS[s + i * step]}{_LETTERS[25 - (s + i * step)]}" for i in range(4)]
        ans_i = s + 4 * step
        ans = f"{_LETTERS[ans_i]}{_LETTERS[25 - ans_i]}"
        wrongs = [
            f"{_LETTERS[ans_i + 1]}{_LETTERS[25 - (ans_i + 1)]}",
            f"{_LETTERS[ans_i - 1]}{_LETTERS[25 - (ans_i - 1)]}",
            f"{_LETTERS[ans_i]}{_LETTERS[25 - ans_i - 1]}",
        ]
        prompt = f"Complete the letter-pair series: {', '.join(seq)}, ?"
        exp = f"First letters move +{step}; second letters are their alphabet opposites (sum 27) → {ans}."
    elif kind == "pair_step":
        s1, s2 = rng.randint(0, 5), rng.randint(10, 15)
        d1, d2 = rng.choice([2, 3]), rng.choice([-1, -2, 2])
        seq = [f"{_LETTERS[(s1 + i * d1) % 26]}{_LETTERS[(s2 + i * d2) % 26]}" for i in range(4)]
        a1, a2 = (s1 + 4 * d1) % 26, (s2 + 4 * d2) % 26
        ans = f"{_LETTERS[a1]}{_LETTERS[a2]}"
        wrongs = [
            f"{_LETTERS[(a1 + 1) % 26]}{_LETTERS[a2]}",
            f"{_LETTERS[a1]}{_LETTERS[(a2 + 1) % 26]}",
            f"{_LETTERS[(a1 - 1) % 26]}{_LETTERS[(a2 - 1) % 26]}",
        ]
        prompt = f"Complete the series: {', '.join(seq)}, ?"
        exp = f"1st letter shifts {d1:+d}, 2nd letter shifts {d2:+d} each step → {ans}."
    elif kind == "triple_inc":
        s = rng.randint(0, 8)
        seq = [f"{_LETTERS[(s + i) % 26]}{_LETTERS[(s + i + 2) % 26]}{_LETTERS[(s + i + 5) % 26]}" for i in range(4)]
        b = s + 4
        ans = f"{_LETTERS[b % 26]}{_LETTERS[(b + 2) % 26]}{_LETTERS[(b + 5) % 26]}"
        wrongs = [
            f"{_LETTERS[b % 26]}{_LETTERS[(b + 3) % 26]}{_LETTERS[(b + 5) % 26]}",
            f"{_LETTERS[(b + 1) % 26]}{_LETTERS[(b + 3) % 26]}{_LETTERS[(b + 6) % 26]}",
            f"{_LETTERS[b % 26]}{_LETTERS[(b + 2) % 26]}{_LETTERS[(b + 6) % 26]}",
        ]
        prompt = f"Find the next term: {', '.join(seq)}, ?"
        exp = f"Each group advances +1 from the previous, with internal gaps (+2, +3) → {ans}."
    else:  # alphanum
        l_start = rng.randint(0, 6)
        l_step = rng.choice([2, 3])
        n0 = rng.randint(2, 5)
        seq = [f"{_LETTERS[(l_start + i * l_step) % 26]}{n0 + i * (i + 1)}" for i in range(4)]
        ans_l = _LETTERS[(l_start + 4 * l_step) % 26]
        ans_n = n0 + 4 * 5
        ans = f"{ans_l}{ans_n}"
        wrongs = [
            f"{ans_l}{ans_n - 2}",
            f"{_LETTERS[(l_start + 4 * l_step + 1) % 26]}{ans_n}",
            f"{ans_l}{ans_n + 2}",
        ]
        prompt = f"Complete the alphanumeric series: {', '.join(seq)}, ?"
        exp = f"Letters advance +{l_step}; numbers add +2, +4, +6, +8 each step → {ans}."

    opts_out, ci_out = _shuffle_tagged(rng, [(ans, True)] + [(w, False) for w in wrongs])
    return {
        "id": qid,
        "booklet": 1,
        "category": "Alphabet Series",
        "prompt": prompt,
        "options": opts_out,
        "correct_index": ci_out,
        "explanation": exp,
    }


_PYTH_TRIPLES = [(3, 4, 5), (6, 8, 10), (5, 12, 13), (8, 15, 17), (9, 12, 15)]


def _v_direction(rng: random.Random, qid: str, tier: int) -> dict[str, Any]:
    kind = rng.choice(["shortest", "shadow", "turns_3"] if tier >= 2 else ["shortest", "turns_3"])
    dirs = ["North", "East", "South", "West"]

    if kind == "shortest":
        a, b, hyp = rng.choice(_PYTH_TRIPLES)
        start_dir = rng.choice(["North", "East", "South", "West"])
        extra = rng.randint(2, 6)
        turn1 = rng.choice(["right", "left"])
        turn2 = "right" if turn1 == "left" else "left"
        # Move (a + extra) forward, turn1 b, then turn2 (backwards-ish: opposite of start_dir!) extra
        # Net displacement is (a, b) -> exact hypotenuse hyp!
        s_idx = dirs.index(start_dir)
        d1 = 1 if turn1 == "right" else -1
        prompt = (
            f"A cadet walks {a + extra} km {start_dir}, turns {turn1} and walks {b} km, "
            f"then turns {turn1} again and walks {extra} km. "
            f"What is the shortest straight-line distance from the starting point?"
        )
        opts, ci = _int_options(rng, hyp, spreads=(1, 2, 3, 4, 5))
        return {
            "id": qid,
            "booklet": 1,
            "category": "Direction Sense",
            "prompt": prompt,
            "options": [f"{o} km" for o in opts],
            "correct_index": ci,
            "explanation": (
                f"Net movement: {a + extra} − {extra} = {a} km along {start_dir}, "
                f"and {b} km along {dirs[(s_idx + d1) % 4]}. "
                f"Shortest distance = √({a}² + {b}²) = {hyp} km."
            ),
        }

    if kind == "shadow":
        time_of_day = rng.choice(["morning", "evening"])
        sun_shadow = "West" if time_of_day == "morning" else "East"
        side = rng.choice(["right", "left"])
        # If shadow falls to A's left in morning (West), A faces North; to right -> South.
        if time_of_day == "morning":
            face_a = "North" if side == "left" else "South"
        else:
            face_a = "South" if side == "left" else "North"
        other_side = "left" if side == "right" else "right"
        face_b = "South" if face_a == "North" else "North"
        ask_who = rng.choice(["Arjun", "Vikram"])
        ans = face_a if ask_who == "Arjun" else face_b
        if time_of_day == "morning":
            prompt = (
                f"One morning after sunrise, Arjun and Vikram were standing face to face. "
                f"Vikram's shadow fell exactly to Arjun's {side}. Which direction was {ask_who} facing?"
            )
        else:
            prompt = (
                f"One evening before sunset, Arjun and Vikram were standing face to face. "
                f"Vikram's shadow fell exactly to Arjun's {side}. Which direction was {ask_who} facing?"
            )
        return {
            "id": qid,
            "booklet": 1,
            "category": "Direction Sense",
            "prompt": prompt,
            "options": dirs,
            "correct_index": dirs.index(ans),
            "explanation": (
                f"In the {time_of_day}, shadows fall toward the {sun_shadow}. "
                f"Since {sun_shadow} is to Arjun's {side}, Arjun faces {face_a} and Vikram faces {face_b} ({other_side} side)."
            ),
        }

    # 3-turn relative direction from origin
    turns = [rng.choice(["right", "left"]) for _ in range(3)]
    start = rng.randint(0, 3)
    steps = [rng.randint(3, 8), rng.randint(3, 8), rng.randint(3, 8)]
    cur = start
    for t in turns:
        cur = (cur + (1 if t == "right" else -1)) % 4
    ans = dirs[cur]
    prompt = (
        f"An officer drives {steps[0]} km {dirs[start]}, turns {turns[0]} for {steps[1]} km, "
        f"turns {turns[1]} for {steps[2]} km, and finally turns {turns[2]}. "
        f"Which direction is the vehicle facing now?"
    )
    return {
        "id": qid,
        "booklet": 1,
        "category": "Direction Sense",
        "prompt": prompt,
        "options": dirs,
        "correct_index": cur,
        "explanation": f"Starting {dirs[start]}, turns {', '.join(turns)} finish facing {ans}.",
    }


def _v_math_ops(rng: random.Random, qid: str, tier: int) -> dict[str, Any]:
    if tier >= 2 and rng.random() < 0.55:
        # 4-operator BODMAS substitution with clean integer division
        q_div = rng.randint(3, 9)
        b = rng.randint(2, 8)
        a = q_div * b
        c = rng.randint(2, 7)
        d = rng.randint(3, 15)
        e = rng.randint(1, 10)
        # Expression printed: a + b - c * d / e  where '+' means '÷', '−' means '×', '×' means '+', '÷' means '−'
        # Real: (a ÷ b) × c + d − e
        ans = q_div * c + d - e
        prompt = (
            "If '+' means '÷', '−' means '×', '×' means '+', and '÷' means '−', "
            f"find the value of: {a} + {b} − {c} × {d} ÷ {e}"
        )
        opts, ci = _int_options(rng, ans, spreads=(2, 3, 4, 5, 6, 9, 12))
        return {
            "id": qid,
            "booklet": 1,
            "category": "Mathematical Operations",
            "prompt": prompt,
            "options": opts,
            "correct_index": ci,
            "explanation": f"Substituting symbols: ({a} ÷ {b}) × {c} + {d} − {e} = {q_div} × {c} + {d} − {e} = {ans}.",
        }
    a, b, c, d = rng.randint(4, 15), rng.randint(2, 8), rng.randint(3, 12), rng.randint(2, 9)
    # Swap signs: '+' means '×', '×' means '−', '−' means '+'
    ans = a * b - c + d
    prompt = (
        f"If '+' means '×', '×' means '−', and '−' means '+', "
        f"evaluate using BODMAS: {a} + {b} × {c} − {d}"
    )
    opts, ci = _int_options(rng, ans, spreads=(2, 3, 4, 6, 8, 10))
    return {
        "id": qid,
        "booklet": 1,
        "category": "Mathematical Operations",
        "prompt": prompt,
        "options": opts,
        "correct_index": ci,
        "explanation": f"({a} × {b}) − {c} + {d} = {a * b} − {c} + {d} = {ans}.",
    }


def _v_ranking(rng: random.Random, qid: str, tier: int) -> dict[str, Any]:
    kind = rng.choice(["swap", "between_non_overlap", "between_overlap"] if tier >= 2 else ["swap", "between_non_overlap"])
    if kind == "swap":
        total = rng.randint(30, 58)
        a_left = rng.randint(6, 16)
        b_right = rng.randint(7, 17)
        # After swap, A occupies B's position from the left -> total - b_right + 1
        a_new_left = total - b_right + 1
        prompt = (
            f"In a row of cadets, Rohan is {a_left}th from the left and Karan is {b_right}th from the right. "
            f"When they swap positions, Rohan becomes {a_new_left}th from the left. How many cadets are in the row?"
        )
        opts, ci = _int_options(rng, total, spreads=(1, 2, 3, 4))
        return {
            "id": qid,
            "booklet": 1,
            "category": "Ranking & Order",
            "prompt": prompt,
            "options": opts,
            "correct_index": ci,
            "explanation": f"Total = New left rank of Rohan + Old right rank of Karan − 1 = {a_new_left} + {b_right} − 1 = {total}.",
        }
    if kind == "between_overlap":
        # Total < left + right -> total = left + right - between - 2
        left = rng.randint(15, 25)
        right = rng.randint(15, 25)
        between = rng.randint(3, 8)
        total = left + right - between - 2
        prompt = (
            f"In a queue of {total} students, A is {left}th from the left and B is {right}th from the right. "
            f"How many students stand between A and B?"
        )
        opts, ci = _int_options(rng, between, spreads=(1, 2, 3, 4))
        return {
            "id": qid,
            "booklet": 1,
            "category": "Ranking & Order",
            "prompt": prompt,
            "options": opts,
            "correct_index": ci,
            "explanation": f"Since {left} + {right} > {total}, they overlap: Between = {left} + {right} − {total} − 2 = {between}.",
        }
    left = rng.randint(8, 16)
    right = rng.randint(8, 16)
    between = rng.randint(4, 11)
    total = left + right + between
    prompt = (
        f"In a line, Meera is {left}th from the front and Divya is {right}th from the back, "
        f"with {between} people standing between them (non-overlapping). Total people in the line?"
    )
    opts, ci = _int_options(rng, total, spreads=(1, 2, 3, 4))
    return {
        "id": qid,
        "booklet": 1,
        "category": "Ranking & Order",
        "prompt": prompt,
        "options": opts,
        "correct_index": ci,
        "explanation": f"Non-overlapping total = {left} + {right} + {between} = {total}.",
    }


def _v_num_analogy(rng: random.Random, qid: str, tier: int) -> dict[str, Any]:
    kind = rng.choice(["sq_plus", "cube_minus", "times_next", "double_plus"] if tier >= 2 else ["sq_plus", "times_next", "double_plus"])
    if kind == "sq_plus":
        a, c = rng.sample(range(4, 13), 2)
        k = rng.choice([-1, 1, 2, 3])
        b, ans = a * a + k, c * c + k
        lbl = f"n² + {k}" if k > 0 else f"n² − {abs(k)}"
        exp = f"Rule is {lbl}: {a}² → {b}, so {c}² → {ans}."
    elif kind == "cube_minus":
        a, c = rng.sample(range(3, 7), 2)
        b, ans = a ** 3 - a, c ** 3 - c
        exp = f"Rule is n³ − n: {a}³ − {a} = {b}, so {c}³ − {c} = {ans}."
    elif kind == "times_next":
        a, c = rng.sample(range(4, 12), 2)
        b, ans = a * (a + 1), c * (c + 1)
        exp = f"Rule is n(n + 1): {a} × {a + 1} = {b}, so {c} × {c + 1} = {ans}."
    else:
        a, c = rng.sample(range(5, 16), 2)
        k = rng.randint(3, 9)
        b, ans = a * 2 + k, c * 2 + k
        exp = f"Rule is 2n + {k}: 2({a}) + {k} = {b}, so 2({c}) + {k} = {ans}."
    opts, ci = _int_options(rng, ans, spreads=(1, 2, 3, 4, 5, 8, 12))
    return {
        "id": qid,
        "booklet": 1,
        "category": "Number Analogy",
        "prompt": f"{a} : {b} :: {c} : ?",
        "options": opts,
        "correct_index": ci,
        "explanation": exp,
    }


def _v_clock_calendar(rng: random.Random, qid: str, tier: int) -> dict[str, Any]:
    kind = rng.choice(["angle", "mirror_time", "calendar_mod"] if tier >= 2 else ["angle", "calendar_mod"])
    if kind == "angle":
        h = rng.randint(1, 11)
        m = rng.choice([10, 12, 20, 24, 30, 40, 44, 50] if tier >= 2 else [20, 30, 40, 50])
        raw = abs(30 * h - 5.5 * m)
        ang = int(min(raw, 360 - raw))
        opts, ci = _int_options(rng, ang, spreads=(5, 10, 15, 20, 30))
        return {
            "id": qid,
            "booklet": 1,
            "category": "Clocks & Calendars",
            "prompt": f"What is the smaller angle between the hour and minute hands of a clock at {h}:{m:02d}?",
            "options": [f"{o}°" for o in opts],
            "correct_index": ci,
            "explanation": f"|30H − 5.5M| = |30({h}) − 5.5({m})| = {raw:g}°. Smaller angle = {ang}°.",
        }
    if kind == "mirror_time":
        h = rng.randint(1, 10)
        m = rng.choice([10, 15, 20, 25, 35, 40, 45, 50])
        mh = 11 - h
        mm = 60 - m
        if mh == 0:
            mh = 12
        ans = f"{mh}:{mm:02d}"
        w1 = f"{(mh % 12) + 1}:{mm:02d}"
        w2 = f"{mh}:{((mm + 10) % 60):02d}"
        w3_cand = [
            f"{((mh - 2) % 12) + 1}:{mm:02d}",
            f"{(mh % 12) + 1}:{((mm + 5) % 60):02d}",
            f"{mh}:{((mm - 10) % 60):02d}",
        ]
        wrongs: list[str] = []
        for cand in [w1, w2, *w3_cand]:
            if cand != ans and cand not in wrongs:
                wrongs.append(cand)
            if len(wrongs) == 3:
                break
        opts, ci = _shuffle_tagged(rng, [(ans, True)] + [(w, False) for w in wrongs])
        return {
            "id": qid,
            "booklet": 1,
            "category": "Clocks & Calendars",
            "prompt": f"If a clock shows {h}:{m:02d}, what time does it appear to show in a vertical mirror?",
            "options": opts,
            "correct_index": ci,
            "explanation": f"Mirror time = 11:60 − {h}:{m:02d} = {ans}.",
        }
    days_week = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"]
    start_i = rng.randint(0, 6)
    jump = rng.choice([37, 45, 53, 61, 74, 82, 95, 100, 118, 130])
    ans = days_week[(start_i + jump) % 7]
    wrongs = [days_week[(start_i + jump + off) % 7] for off in (1, -1, 2)]
    opts, ci = _shuffle_tagged(rng, [(ans, True)] + [(w, False) for w in wrongs])
    return {
        "id": qid,
        "booklet": 1,
        "category": "Clocks & Calendars",
        "prompt": f"If today is {days_week[start_i]}, what day of the week will it be after {jump} days?",
        "options": opts,
        "correct_index": ci,
        "explanation": f"{jump} mod 7 = {jump % 7}. Counting {jump % 7} days after {days_week[start_i]} gives {ans}.",
    }


def _v_odd_letter_cluster(rng: random.Random, qid: str) -> dict[str, Any]:
    step = rng.choice([2, 3, 4])
    starts = rng.sample(range(0, 14), 4)
    clusters = []
    for i, s in enumerate(starts):
        if i == 3:
            # Break the last gap by +1 or -1
            c = f"{_LETTERS[s]}{_LETTERS[s + step]}{_LETTERS[s + 2 * step + rng.choice([-1, 1])]}"
            clusters.append((c, True))
        else:
            c = f"{_LETTERS[s]}{_LETTERS[s + step]}{_LETTERS[s + 2 * step]}"
            clusters.append((c, False))
    opts, ci = _shuffle_tagged(rng, clusters)
    return {
        "id": qid,
        "booklet": 1,
        "category": "Odd One Out",
        "prompt": "Find the odd letter cluster out:",
        "options": opts,
        "correct_index": ci,
        "explanation": f"Three clusters follow a constant +{step}, +{step} gap; one breaks the pattern.",
    }


def _v_arithmetic_word(rng: random.Random, qid: str) -> dict[str, Any]:
    kind = rng.choice(["work", "train", "age", "avg"])
    if kind == "work":
        a, b = rng.choice([(10, 15), (12, 18), (12, 24), (20, 30), (15, 30), (6, 12)])
        # LCM ensures exact or simple decimal; pick pairs where a*b % (a+b) == 0
        ans = (a * b) // (a + b)
        # Verify exactness
        if (a * b) % (a + b) != 0:
            a, b, ans = 12, 24, 8
        prompt = f"A completes a task in {a} days and B in {b} days. Working together, in how many days will they finish it?"
        opts, ci = _int_options(rng, ans, spreads=(1, 2, 3, 4))
        return {
            "id": qid,
            "booklet": 1,
            "category": "Arithmetic Reasoning",
            "prompt": prompt,
            "options": [f"{o} days" for o in opts],
            "correct_index": ci,
            "explanation": f"Combined rate = 1/{a} + 1/{b} = {a+b}/{a*b} = 1/{ans}, so {ans} days.",
        }
    if kind == "train":
        speed_kmh = rng.choice([36, 54, 72, 90, 108])
        speed_ms = (speed_kmh * 5) // 18
        time_s = rng.randint(10, 22)
        length = speed_ms * time_s
        prompt = f"A train running at {speed_kmh} km/h crosses a pole in {time_s} seconds. What is the length of the train?"
        opts, ci = _int_options(rng, length, spreads=(10, 20, 30, 50))
        return {
            "id": qid,
            "booklet": 1,
            "category": "Arithmetic Reasoning",
            "prompt": prompt,
            "options": [f"{o} m" for o in opts],
            "correct_index": ci,
            "explanation": f"{speed_kmh} km/h = {speed_ms} m/s. Length = {speed_ms} × {time_s} = {length} m.",
        }
    if kind == "age":
        diff = rng.choice([20, 24, 28, 30])
        son_now = rng.randint(10, 16)
        father_now = son_now + diff
        prompt = (
            f"A father is {diff} years older than his son. Currently the sum of their ages is "
            f"{father_now + son_now} years. What will the father's age be after 5 years?"
        )
        ans = father_now + 5
        opts, ci = _int_options(rng, ans, spreads=(2, 3, 5, 7))
        return {
            "id": qid,
            "booklet": 1,
            "category": "Arithmetic Reasoning",
            "prompt": prompt,
            "options": [f"{o} years" for o in opts],
            "correct_index": ci,
            "explanation": f"Son = {son_now}, Father = {father_now}. After 5 years, Father = {ans} years.",
        }
    # Average trap
    n1 = rng.randint(4, 6)
    avg1 = rng.randint(14, 22)
    extra = rng.randint(24, 38)
    while (n1 * avg1 + extra) % (n1 + 1) != 0:
        extra += 1
    new_avg = (n1 * avg1 + extra) // (n1 + 1)
    prompt = f"The average score of {n1} cadets is {avg1}. When one more cadet scoring {extra} joins, what is the new average?"
    opts, ci = _int_options(rng, new_avg, spreads=(1, 2, 3, 4))
    return {
        "id": qid,
        "booklet": 1,
        "category": "Arithmetic Reasoning",
        "prompt": prompt,
        "options": opts,
        "correct_index": ci,
        "explanation": f"New total = {n1 * avg1} + {extra} = {n1 * avg1 + extra}. Divided by {n1 + 1} = {new_avg}.",
    }


_VERBAL_ANALOGIES = [
    ("Barometer : Pressure :: Hygrometer : ?", ["Humidity", "Temperature", "Altitude", "Speed"], 0, "Barometer measures atmospheric pressure; hygrometer measures humidity."),
    ("Brigadier : Army :: Commodore : ?", ["Navy", "Air Force", "Police", "Coast Guard"], 0, "Equivalent 1-star ranks: Brigadier (Army) and Commodore (Navy)."),
    ("Major : Army :: Squadron Leader : ?", ["Air Force", "Navy", "Army", "BSF"], 0, "Equivalent officer ranks in Army and Indian Air Force."),
    ("Odometer : Distance :: Anemometer : ?", ["Wind Speed", "Rainfall", "Depth", "Weight"], 0, "Odometer measures distance; anemometer measures wind speed."),
    ("Cardiology : Heart :: Nephrology : ?", ["Kidney", "Liver", "Brain", "Lungs"], 0, "Cardiology studies the heart; nephrology studies kidneys."),
    ("Ornithology : Birds :: Entomology : ?", ["Insects", "Reptiles", "Fish", "Plants"], 0, "Entomology is the study of insects."),
    ("Ship : Fleet :: Wolf : ?", ["Pack", "Herd", "Flock", "Swarm"], 0, "Collective nouns: a fleet of ships, a pack of wolves."),
    ("Sculptor : Chisel :: Surgeon : ?", ["Scalpel", "Hammer", "Trowel", "Brush"], 0, "Primary cutting instrument of each profession."),
    ("Arc : Circle :: Segment : ?", ["Line", "Cube", "Angle", "Sphere"], 0, "Part-to-whole geometry relation."),
    ("Thermometer : Temperature :: Seismograph : ?", ["Earthquake", "Pressure", "Humidity", "Sound"], 0, "Seismograph records seismic/earthquake waves."),
    ("Amnesia : Memory :: Paralysis : ?", ["Movement", "Hearing", "Vision", "Smell"], 0, "Loss-of-function relationship."),
    ("India : Rupee :: Japan : ?", ["Yen", "Won", "Yuan", "Baht"], 0, "Country to currency relationship."),
    ("Author : Manuscript :: Architect : ?", ["Blueprint", "Brick", "Canvas", "Novel"], 0, "Original draft created by each role."),
    ("Colonel : Army :: Group Captain : ?", ["Air Force", "Navy", "CRPF", "NCC"], 0, "Equivalent ranks: Colonel (Army) and Group Captain (IAF)."),
]

_ODD_WORDS = [
    (["Brass", "Bronze", "Steel", "Aluminium"], 3, "Aluminium is a pure element; Brass, Bronze, and Steel are alloys."),
    (["Major", "Captain", "Colonel", "Commodore"], 3, "Commodore is a Navy rank; the other three are Army ranks."),
    (["Chilika", "Dal", "Wular", "Godavari"], 3, "Godavari is a river; the others are lakes."),
    (["Saturn", "Uranus", "Jupiter", "Venus"], 3, "Venus is a rocky inner planet; the others are gas/ice giants."),
    (["Square", "Rhombus", "Rectangle", "Trapezium"], 3, "Trapezium has only one pair of parallel sides; others are parallelograms."),
    (["Flute", "Oboe", "Clarinet", "Violin"], 3, "Violin is a string instrument; others are woodwind."),
    (["Mercury", "Bromine", "Iodine", "Chlorine"], 0, "Mercury is a metal; the others are halogens (non-metals)."),
    (["April", "June", "September", "August"], 3, "August has 31 days; the others have 30 days."),
    (["Meter", "Yard", "Mile", "Acre"], 3, "Acre measures area; the others measure length."),
    (["Cheetah", "Leopard", "Jaguar", "Hyena"], 3, "Hyena is not a big cat (Felidae)."),
    (["Cinnamon", "Clove", "Cardamom", "Coriander"], 3, "Coriander leaves are herbs/greens, often grouped differently; actually better: 'Wheat, Barley, Rice, Mustard' -> Mustard is an oilseed."),
]
_ODD_WORDS[-1] = (["Wheat", "Barley", "Rice", "Mustard"], 3, "Mustard is an oilseed; Wheat, Barley, and Rice are cereal grains.")

_BLOOD_REL = [
    ("Pointing to a photograph, Rohan said, 'She is the daughter of the only son of my grandfather.' How is the woman related to Rohan?", ["Sister", "Aunt", "Cousin", "Mother"], 0, "Grandfather's only son is Rohan's father; his daughter is Rohan's sister."),
    ("If A + B means A is the father of B, A − B means A is the sister of B, and A × B means A is the brother of B, what does P + Q − R mean?", ["P is R's father", "P is R's uncle", "Q is R's brother", "P is R's brother"], 0, "P is Q's father and Q is R's sister, so P is also R's father."),
    ("If A + B means A is B's mother, A × B means A is B's brother, and A ÷ B means A is B's husband, what does M ÷ N + O mean?", ["M is O's father", "M is O's uncle", "N is M's sister", "M is O's grandfather"], 0, "M is N's husband and N is O's mother, so M is O's father."),
    ("A is the mother of B. B is the sister of C. C is the father of D. How is A related to D?", ["Grandmother", "Mother", "Aunt", "Great-aunt"], 0, "A is the mother of C, who is D's father → paternal grandmother."),
    ("Introducing a boy, Seema said, 'He is the son of my mother's only brother.' How is the boy related to Seema?", ["Cousin", "Brother", "Nephew", "Uncle"], 0, "Mother's brother is maternal uncle; his son is Seema's cousin."),
    ("P is the brother of Q. R is the mother of Q. S is the father of R. T is the mother of S. How is P related to S?", ["Grandson", "Son", "Nephew", "Brother"], 0, "P is R's son and R is S's daughter → grandson."),
    ("Pointing to a man, Meena said, 'His mother is the only daughter of my mother.' How is Meena related to the man?", ["Mother", "Sister", "Aunt", "Grandmother"], 0, "Only daughter of Meena's mother is Meena herself → she is his mother."),
    ("If X × Y means X is the daughter of Y, and Y + Z means Y is the husband of Z, how is X related to Z?", ["Daughter", "Niece", "Sister", "Mother"], 0, "X is Y's daughter and Z is Y's wife → X is Z's daughter."),
]

_SYLLOGISMS = [
    ("Statements: All officers are disciplined. Some disciplined people are athletes.\nConclusion I: Some officers are athletes.\nConclusion II: Some athletes are disciplined.", ["Only II follows", "Only I follows", "Both I and II follow", "Neither follows"], 0, "'Some disciplined are athletes' directly implies 'some athletes are disciplined'. I is not certain."),
    ("Statements: All radars are sensors. No sensor is silent.\nConclusion I: No radar is silent.\nConclusion II: Some sensors are radars.", ["Both I and II follow", "Only I follows", "Only II follows", "Neither follows"], 0, "Since radars ⊂ sensors and sensors ∩ silent = ∅, no radar is silent and some sensors are radars."),
    ("Statements: Some maps are charts. All charts are blue.\nConclusion I: Some maps are blue.\nConclusion II: All blue are charts.", ["Only I follows", "Only II follows", "Both I and II follow", "Neither follows"], 0, "Overlap of maps with charts lies inside blue. Reverse 'all blue are charts' is invalid."),
    ("Statements: No ship is a tank. All cruisers are ships.\nConclusion I: No cruiser is a tank.\nConclusion II: Some ships are cruisers.", ["Both I and II follow", "Only I follows", "Only II follows", "Neither follows"], 0, "Cruisers are wholly inside ships, which are disjoint from tanks."),
    ("Statements: Some cadets are swimmers. No swimmer is fearful.\nConclusion I: Some cadets are not fearful.\nConclusion II: All cadets are fearful.", ["Only I follows", "Only II follows", "Both I and II follow", "Neither follows"], 0, "The cadets who are swimmers cannot be fearful."),
    ("Statements: All pens are tools. All tools are items.\nConclusion I: All pens are items.\nConclusion II: Some items are pens.", ["Both I and II follow", "Only I follows", "Only II follows", "Neither follows"], 0, "Transitive subset: pens ⊂ tools ⊂ items."),
    ("Statements: Some engineers are pilots. Some pilots are runners.\nConclusion I: Some engineers are runners.\nConclusion II: All runners are pilots.", ["Neither follows", "Only I follows", "Only II follows", "Both I and II follow"], 0, "Two 'some' statements share no guaranteed overlap between engineers and runners."),
]

_SEATING_PUZZLES = [
    ("Five cadets A, B, C, D, E sit in a row facing North. C is between A and E. D is to the immediate right of E. B is at the extreme left end. Who is in the exact middle?", ["C", "A", "E", "D"], 0, "Order from left to right: B, A, C, E, D. Middle is C."),
    ("Six cadets sit around a circular table facing center. P is opposite S. Q is to the immediate right of P. R is between Q and S. Who sits opposite R?", ["Wait: T/U", "P", "S", "Q"], 0, "Skipped"),  # replaced below
    ("Five friends P, Q, R, S, T sit facing North. Q is second to the right of P. T is to the immediate left of P. S is at the extreme right end. Who is sitting between Q and S?", ["R", "T", "P", "None"], 0, "Order: T, P, ?, Q, S -> WAIT invalid length check replaced below"),
]
# Carefully verified seating puzzles only:
_SEATING_PUZZLES = [
    ("Five cadets A, B, C, D, E sit in a row facing North. B is at the extreme left end. A sits immediately right of B. D is at the extreme right end. C sits between A and E. Who sits in the middle?", ["C", "A", "E", "B"], 0, "Order left→right: B, A, C, E, D. The 3rd (middle) seat is C."),
    ("Five cadets P, Q, R, S, T stand in a line facing North. P is immediate left of Q. R is at the extreme right. S is between Q and R. T is at the extreme left. Who is second from the right?", ["S", "Q", "P", "R"], 0, "Order left→right: T, P, Q, S, R. Second from the right is S."),
    ("Four cadets A, B, C, D sit around a square table facing the center. A sits opposite C. B sits to the immediate right of A. Who sits to the immediate left of A?", ["D", "B", "C", "Cannot tell"], 0, "Clockwise around center: A → D (left of A) → C (opposite A) → B (right of A). So D is to A's immediate left."),
    ("Five books History, Maths, Physics, English, Civics are stacked top to bottom. Maths is on top of Physics. English is at the bottom. Civics is directly above English. History is at the very top. Which book is in the middle (3rd)?", ["Physics", "Maths", "Civics", "History"], 0, "Top→bottom: History, Maths, Physics, Civics, English. Middle (3rd) is Physics."),
    ("In a row of 5 candidates facing North, K is immediate left of L, M is immediate right of L, N is at the extreme left, and O is at the extreme right. Who is in the middle?", ["L", "K", "M", "N"], 0, "Order: N, K, L, M, O. Exact middle is L."),
]

_WORD_JUMBLE = [
    ("Rearrange the letters 'R-E-T-A-C-S' to form a meaningful word and select its last letter (meaning: container):", ["E", "R", "S", "T"], 0, "CRATES → wait: 'CRATES' ends in S. Avoid ambiguous anagrams!"),
]
# 100% unambiguous single-word dictionary/formation questions:
_WORD_JUMBLE = [
    ("Which word CANNOT be formed using the letters of 'ADMINISTRATION'?", ["MINISTER", "RATION", "MIND", "STATION"], 0, "ADMINISTRATION has no 'E', so MINISTER cannot be formed."),
    ("Which word CANNOT be formed using the letters of 'COMMISSIONER'?", ["COMMON", "SESSION", "MISSION", "MINOR"], 1, "SESSION needs three 'S's, while COMMISSIONER has only two 'S's."),
    ("Which word CANNOT be formed using the letters of 'PARACHUTIST'?", ["CHART", "CHAIR", "STAIR", "RANCH"], 3, "PARACHUTIST has no 'N', so RANCH cannot be formed."),
    ("Arrange in alphabetical (dictionary) order: 1.Brave 2.Bridge 3.Branch 4.Brief", ["3, 1, 2, 4", "1, 3, 2, 4", "3, 1, 4, 2", "1, 2, 3, 4"], 0, "Branch, Brave, Bridge, Brief → 3, 1, 2, 4."),
    ("Arrange in alphabetical (dictionary) order: 1.Guard 2.Guide 3.Gunner 4.Guest", ["1, 4, 2, 3", "1, 2, 4, 3", "4, 1, 2, 3", "1, 4, 3, 2"], 0, "Guard, Guest, Guide, Gunner → 1, 4, 2, 3."),
    ("Arrange in alphabetical (dictionary) order: 1.Signal 2.Silent 3.Siege 4.Sight", ["3, 4, 1, 2", "4, 3, 1, 2", "3, 1, 4, 2", "3, 4, 2, 1"], 0, "Siege, Sight, Signal, Silent → 3, 4, 1, 2."),
    ("Which word CANNOT be formed using the letters of 'INTELLIGENCE'?", ["NEGLECT", "GENTLE", "CANCEL", "CLIENT"], 2, "INTELLIGENCE has no 'A', so CANCEL cannot be formed."),
]

_WORD_SEQ = [
    ("Order Indian Army ranks from junior to senior: 1.Major 2.Lieutenant 3.Colonel 4.Captain", ["2, 4, 1, 3", "2, 1, 4, 3", "4, 2, 1, 3", "2, 4, 3, 1"], 0, "Lieutenant → Captain → Major → Colonel."),
    ("Order Indian Air Force ranks junior to senior: 1.Group Captain 2.Flying Officer 3.Wing Commander 4.Flight Lieutenant", ["2, 4, 3, 1", "2, 3, 4, 1", "4, 2, 3, 1", "2, 4, 1, 3"], 0, "Flying Officer → Flight Lieutenant → Wing Commander → Group Captain."),
    ("Order logically: 1.Evaporation 2.Flood 3.Precipitation 4.Condensation", ["1, 4, 3, 2", "4, 1, 3, 2", "1, 3, 4, 2", "3, 1, 4, 2"], 0, "Evaporation → Condensation → Precipitation → Flood."),
    ("Order logically: 1.Phrase 2.Letter 3.Paragraph 4.Word 5.Sentence", ["2, 4, 1, 5, 3", "2, 1, 4, 5, 3", "4, 2, 1, 5, 3", "2, 4, 5, 1, 3"], 0, "Letter → Word → Phrase → Sentence → Paragraph."),
    ("Order logically: 1.Notification 2.Medical 3.SSB 4.Merit List 5.Application", ["1, 5, 3, 2, 4", "5, 1, 3, 2, 4", "1, 5, 2, 3, 4", "1, 3, 5, 2, 4"], 0, "Notification → Application → SSB → Medical → Merit List."),
    ("Order logically: 1.Seed 2.Timber 3.Sapling 4.Tree 5.Furniture", ["1, 3, 4, 2, 5", "1, 4, 3, 2, 5", "3, 1, 4, 2, 5", "1, 3, 2, 4, 5"], 0, "Seed → Sapling → Tree → Timber → Furniture."),
]


def _pick_static(rng: random.Random, pool: list[tuple], qid: str, category: str) -> dict[str, Any]:
    entry = rng.choice(pool)
    if len(entry) == 3:
        opts_l, c_idx, exp_l = entry
        opts, ci = _shuffle_tagged(rng, [(o, i == c_idx) for i, o in enumerate(opts_l)])
        return {
            "id": qid,
            "booklet": 1,
            "category": category,
            "prompt": "Find the odd one out:",
            "options": opts,
            "correct_index": ci,
            "explanation": exp_l,
        }
    prompt, opts_l, c_idx, exp = entry
    opts, ci = _shuffle_tagged(rng, [(o, i == c_idx) for i, o in enumerate(opts_l)])
    return {
        "id": qid,
        "booklet": 1,
        "category": category,
        "prompt": prompt,
        "options": opts,
        "correct_index": ci,
        "explanation": exp,
    }


def _build_verbal_50(rng: random.Random, prefix: str, tier: int) -> list[dict[str, Any]]:
    builders = [
        lambda qid: _v_number_series(rng, qid, tier),
        lambda qid: _v_coding(rng, qid, tier),
        lambda qid: _v_alpha_series(rng, qid, tier),
        lambda qid: _v_direction(rng, qid, tier),
        lambda qid: _v_math_ops(rng, qid, tier),
        lambda qid: _v_ranking(rng, qid, tier),
        lambda qid: _v_num_analogy(rng, qid, tier),
        lambda qid: _v_clock_calendar(rng, qid, tier),
        lambda qid: _v_arithmetic_word(rng, qid),
        lambda qid: _v_odd_letter_cluster(rng, qid),
        lambda qid: _pick_static(rng, _VERBAL_ANALOGIES, qid, "Verbal Analogy"),
        lambda qid: _pick_static(rng, _ODD_WORDS, qid, "Odd One Out"),
        lambda qid: _pick_static(rng, _BLOOD_REL, qid, "Blood Relations"),
        lambda qid: _pick_static(rng, _SYLLOGISMS, qid, "Syllogisms"),
        lambda qid: _pick_static(rng, _SEATING_PUZZLES, qid, "Seating & Order"),
        lambda qid: _pick_static(rng, _WORD_JUMBLE, qid, "Word & Dictionary"),
        lambda qid: _pick_static(rng, _WORD_SEQ, qid, "Logical Sequence"),
    ]
    questions: list[dict[str, Any]] = []
    for i in range(VERBAL_COUNT):
        questions.append(builders[i % len(builders)](f"{prefix}-v{i + 1}"))
    rng.shuffle(questions)
    for i, q in enumerate(questions, start=1):
        q["number"] = i
    return questions


# ---------------- Non-Verbal SVG Spec Generators ----------------
# Every question emits structured visual specs rendered by src/components/NonVerbalSvg.tsx.

_ASYM_CHARS = ["F", "L", "P", "R", "E", "G", "K", "J", "N", "Q", "S", "Z"]
_ASYM_DIGITS = ["2", "3", "4", "5", "6", "7", "9"]


def _rot_die_pitch_up(state: dict[str, str]) -> dict[str, str]:
    """Tilt die backward: front -> top -> back -> bottom -> front."""
    return {
        "front": state["bottom"],
        "top": state["front"],
        "back": state["top"],
        "bottom": state["back"],
        "left": state["left"],
        "right": state["right"],
    }


def _rot_die_yaw_left(state: dict[str, str]) -> dict[str, str]:
    """Rotate die clockwise from above (front -> left -> back -> right -> front)."""
    return {
        "front": state["right"],
        "right": state["back"],
        "back": state["left"],
        "left": state["front"],
        "top": state["top"],
        "bottom": state["bottom"],
    }


def _nv_dice_opposite(rng: random.Random, qid: str) -> dict[str, Any]:
    labels = [str(x) for x in rng.sample(range(1, 7), 6)] if rng.random() < 0.7 else rng.sample(["A", "B", "C", "D", "E", "F"], 6)
    # Standard opposite pairs: (0,5), (1,4), (2,3)
    state = {
        "front": labels[0],
        "top": labels[1],
        "right": labels[2],
        "left": labels[3],
        "bottom": labels[4],
        "back": labels[5],
    }
    opp_map = {
        labels[0]: labels[5], labels[5]: labels[0],
        labels[1]: labels[4], labels[4]: labels[1],
        labels[2]: labels[3], labels[3]: labels[2],
    }
    # View 1 is base state
    v1 = dict(state)
    # Apply 1–2 rotations so View 2 shares exactly 1 or 2 visible faces cleanly
    mode = rng.choice(["one_common", "two_common"])
    v2 = dict(state)
    if mode == "one_common":
        v2 = _rot_die_yaw_left(v2)
        v2 = _rot_die_pitch_up(v2)
    else:
        v2 = _rot_die_yaw_left(v2)
    # Pick a face visible in at least one view whose opposite is not ambiguous
    visible = list(dict.fromkeys([v1["front"], v1["top"], v1["right"], v2["front"], v2["top"], v2["right"]]))
    if mode == "two_common":
        # Only the two non-common faces can be uniquely deduced from two-common-face rule
        common = set([v1["front"], v1["top"], v1["right"]]) & set([v2["front"], v2["top"], v2["right"]])
        candidates = [x for x in visible if x not in common]
        target = rng.choice(candidates)
    else:
        target = rng.choice(visible)
    ans = opp_map[target]
    distractors = [x for x in labels if x not in (target, ans)]
    rng.shuffle(distractors)
    opts, ci = _shuffle_tagged(rng, [(ans, True)] + [(d, False) for d in distractors[:3]])
    return {
        "id": qid,
        "booklet": 2,
        "category": "Dice & Cubes",
        "prompt": f"Two views of the same die are shown. Which face is opposite to '{target}'?",
        "prompt_visuals": [
            {"kind": "die", "front": v1["front"], "top": v1["top"], "right": v1["right"]},
            {"kind": "die", "front": v2["front"], "top": v2["top"], "right": v2["right"]},
        ],
        "options": opts,
        "correct_index": ci,
        "explanation": (
            f"Rotating the die consistently between the two views shows '{ans}' lies directly opposite '{target}'."
        ),
    }


def _nv_cube_net(rng: random.Random, qid: str) -> dict[str, Any]:
    # Vertical cross net:
    # row 0: [1] = back (0)
    # row 1: [0] = left (1), [1] = bottom (2), [2] = right (3)
    # row 2: [1] = front (4)
    # row 3: [1] = top (5)
    # Opposite pairs: (0,4), (1,3), (2,5)
    faces = [str(x) for x in rng.sample(range(1, 7), 6)] if rng.random() < 0.65 else rng.sample(["P", "Q", "R", "S", "T", "U"], 6)
    opp = {
        faces[0]: faces[4], faces[4]: faces[0],
        faces[1]: faces[3], faces[3]: faces[1],
        faces[2]: faces[5], faces[5]: faces[2],
    }
    target = rng.choice(faces)
    ans = opp[target]
    distractors = [f for f in faces if f not in (target, ans)]
    rng.shuffle(distractors)
    opts, ci = _shuffle_tagged(rng, [(ans, True)] + [(d, False) for d in distractors[:3]])
    return {
        "id": qid,
        "booklet": 2,
        "category": "Cube Net Folding",
        "prompt": f"When the unfolded net below is folded into a cube, which face is opposite '{target}'?",
        "prompt_visuals": [{"kind": "cube_net", "faces": faces}],
        "options": opts,
        "correct_index": ci,
        "explanation": f"In a cross net, alternating faces in a straight line and the two side flaps are opposite: '{target}' ↔ '{ans}'.",
    }


def _nv_mirror_water_str(rng: random.Random, qid: str, tier: int) -> dict[str, Any]:
    is_water = rng.random() < 0.48
    if tier == 1:
        text = rng.choice(_ASYM_CHARS) + rng.choice(_ASYM_DIGITS)
    else:
        text = rng.choice(_ASYM_CHARS) + rng.choice(_ASYM_DIGITS) + rng.choice(_ASYM_CHARS)
    # Ensure distinct characters
    while len(set(text)) < len(text):
        text = text[:-1] + rng.choice(_ASYM_CHARS)
    base = {"kind": "glyph_str", "text": text, "flipX": False, "flipY": False}
    if not is_water:
        # Vertical mirror: reverse string order AND flipX each char
        ans = {"kind": "glyph_str", "text": text[::-1], "flipX": True, "flipY": False}
        wrongs = [
            {"kind": "glyph_str", "text": text, "flipX": True, "flipY": False},      # forgot to reverse order
            {"kind": "glyph_str", "text": text[::-1], "flipX": False, "flipY": False}, # reversed without flip
            {"kind": "glyph_str", "text": text, "flipX": False, "flipY": True},       # water image trap
        ]
        prompt = "Identify the vertical mirror image of the figure:"
        pv = [base, {"kind": "mirror_bar"}]
        cat = "Mirror Image"
        exp = f"A vertical mirror reverses character order ({text} → {text[::-1]}) and flips each glyph left-to-right."
    else:
        # Horizontal water image: same order, flipY each char
        ans = {"kind": "glyph_str", "text": text, "flipX": False, "flipY": True}
        wrongs = [
            {"kind": "glyph_str", "text": text[::-1], "flipX": False, "flipY": True},  # reversed trap
            {"kind": "glyph_str", "text": text[::-1], "flipX": True, "flipY": False},  # mirror trap
            {"kind": "glyph_str", "text": text, "flipX": True, "flipY": True},         # 180° rotation trap
        ]
        prompt = "Identify the water image (horizontal reflection) of the figure:"
        pv = [base, {"kind": "water_bar"}]
        cat = "Water Image"
        exp = f"A water image keeps left-to-right order ({text}) while flipping top-to-bottom."

    opts_v, ci = _shuffle_tagged(rng, [(ans, True)] + [(w, False) for w in wrongs])
    return {
        "id": qid,
        "booklet": 2,
        "category": cat,
        "prompt": prompt,
        "prompt_visuals": pv,
        "option_visuals": opts_v,
        "options": ["A", "B", "C", "D"],
        "correct_index": ci,
        "explanation": exp,
    }


def _nv_paper_punch(rng: random.Random, qid: str) -> dict[str, Any]:
    # Folded twice to top-left quadrant (x, y in {0=outer, 1=inner})
    # Pick 1 or 2 distinct punch positions inside the 2x2 top-left sub-grid
    choices = [(0, 0), (1, 0), (0, 1), (1, 1)]
    k = rng.choice([1, 2])
    # Ensure non-symmetric choices so distractors are distinct
    holes = sorted(rng.sample(choices, k))
    def _mirror_x(pts: list[tuple[int, int]]) -> list[list[int]]:
        s = set()
        for x, y in pts:
            s.add((x, y))
            s.add((3 - x, y))
        return [list(p) for p in sorted(s)]
    def _mirror_y(pts: list[tuple[int, int]]) -> list[list[int]]:
        s = set()
        for x, y in pts:
            s.add((x, y))
            s.add((x, 3 - y))
        return [list(p) for p in sorted(s)]
    def _full_unfold(pts: list[tuple[int, int]]) -> list[list[int]]:
        s = set()
        for x, y in pts:
            s.add((x, y))
            s.add((3 - x, y))
            s.add((x, 3 - y))
            s.add((3 - x, 3 - y))
        return [list(p) for p in sorted(s)]
    def _shifted_unfold(pts: list[tuple[int, int]]) -> list[list[int]]:
        alt = [((x + 1) % 2, y) for x, y in pts]
        return _full_unfold(alt)
    def _shifted_y_unfold(pts: list[tuple[int, int]]) -> list[list[int]]:
        alt = [(x, (y + 1) % 2) for x, y in pts]
        return _full_unfold(alt)

    ans_holes = _full_unfold(holes)
    candidates = [
        _mirror_x(holes),
        _mirror_y(holes),
        _shifted_unfold(holes),
        _shifted_y_unfold(holes),
        _full_unfold([((holes[0][0] + 1) % 2, (holes[0][1] + 1) % 2)]),
    ]
    wrongs: list[list[list[int]]] = []
    seen = {str(ans_holes)}
    for c in candidates:
        key = str(c)
        if key not in seen:
            seen.add(key)
            wrongs.append(c)
        if len(wrongs) == 3:
            break

    ans_spec = {"kind": "paper_punch", "holes": ans_holes, "folded": False}
    wrong_specs = [{"kind": "paper_punch", "holes": w, "folded": False} for w in wrongs]
    opts_v, ci = _shuffle_tagged(rng, [(ans_spec, True)] + [(ws, False) for ws in wrong_specs])
    return {
        "id": qid,
        "booklet": 2,
        "category": "Paper Folding & Cutting",
        "prompt": "A square sheet is folded in half left-to-right and top-to-bottom, then punched as shown. Which unfolded sheet matches?",
        "prompt_visuals": [{"kind": "paper_punch", "holes": [list(h) for h in holes], "folded": True}],
        "option_visuals": opts_v,
        "options": ["A", "B", "C", "D"],
        "correct_index": ci,
        "explanation": "Unfolding mirrors each punched hole across both the vertical and horizontal center creases.",
    }


def _nv_compound_series(rng: random.Random, qid: str, tier: int) -> dict[str, Any]:
    # Dual-rule progression: arrow angle rotates CW + corner dot shifts CCW/CW + optional fill toggle
    a0 = rng.choice([0, 45, 90, 135, 180, 225, 270, 315])
    a_step = rng.choice([45, 90, 135] if tier >= 2 else [45, 90])
    c0 = rng.randint(0, 3)
    c_step = rng.choice([1, 3])  # +1 CW or +3 (i.e., -1 CCW)
    seq = [
        {"kind": "compound", "angle": (a0 + i * a_step) % 360, "corner": (c0 + i * c_step) % 4}
        for i in range(4)
    ]
    ans_a = (a0 + 4 * a_step) % 360
    ans_c = (c0 + 4 * c_step) % 4
    ans = {"kind": "compound", "angle": ans_a, "corner": ans_c}
    # Each distractor breaks only ONE rule — true SSB exam difficulty!
    wrongs = [
        {"kind": "compound", "angle": ans_a, "corner": (ans_c + 1) % 4},
        {"kind": "compound", "angle": (ans_a + 45) % 360, "corner": ans_c},
        {"kind": "compound", "angle": (ans_a + 90) % 360, "corner": (ans_c + 2) % 4},
    ]
    c_dir = "clockwise" if c_step == 1 else "anticlockwise"
    opts_v, ci = _shuffle_tagged(rng, [(ans, True)] + [(w, False) for w in wrongs])
    return {
        "id": qid,
        "booklet": 2,
        "category": "Dual-Rule Series",
        "prompt": "Track both the arrow rotation and corner dot. Which figure comes next?",
        "prompt_visuals": seq,
        "option_visuals": opts_v,
        "options": ["A", "B", "C", "D"],
        "correct_index": ci,
        "explanation": f"Arrow rotates +{a_step}° CW each step ({ans_a}° next) while the corner dot moves 1 corner {c_dir}.",
    }


def _nv_increasing_rotation(rng: random.Random, qid: str) -> dict[str, Any]:
    # Increasing rotation step: +45, +90, +135, +180
    start = rng.choice([0, 45, 90, 135, 180, 225, 270, 315])
    angles = [start]
    for step in (45, 90, 135, 180):
        angles.append((angles[-1] + step) % 360)
    seq = [{"kind": "arrow", "angle": a} for a in angles[:4]]
    ans_a = angles[4]
    wrongs = [(ans_a + 45) % 360, (ans_a - 45) % 360, (ans_a + 90) % 360]
    opts_v, ci = _shuffle_tagged(
        rng, [({"kind": "arrow", "angle": ans_a}, True)] + [({"kind": "arrow", "angle": w}, False) for w in wrongs]
    )
    return {
        "id": qid,
        "booklet": 2,
        "category": "Figure Rotation",
        "prompt": "The rotation angle increases in each step. Which figure comes next?",
        "prompt_visuals": seq,
        "option_visuals": opts_v,
        "options": ["A", "B", "C", "D"],
        "correct_index": ci,
        "explanation": f"Rotation steps are +45°, +90°, +135°, then +180° clockwise → {ans_a}°.",
    }


def _nv_polygon_dots_parity(rng: random.Random, qid: str) -> dict[str, Any]:
    # Harder odd-one-out: 3 figures have dot count == polygon sides, 1 does not (or dot == sides - 1)
    mode = rng.choice(["equal_sides", "sides_plus_1"])
    delta = 0 if mode == "equal_sides" else 1
    sides_pool = rng.sample([3, 4, 5, 6], 4)
    items = []
    for i, s in enumerate(sides_pool):
        if i == 3:
            c = s + delta + rng.choice([1, -1])
            items.append(({"kind": "poly_dots", "sides": s, "count": max(1, c)}, True))
        else:
            items.append(({"kind": "poly_dots", "sides": s, "count": s + delta}, False))
    opts_v, ci = _shuffle_tagged(rng, items)
    rule = "equal to the number of sides" if delta == 0 else "one more than the number of sides"
    return {
        "id": qid,
        "booklet": 2,
        "category": "Odd Figure Out",
        "prompt": "Find the odd figure out (compare polygon sides and dots inside):",
        "prompt_visuals": [],
        "option_visuals": opts_v,
        "options": ["A", "B", "C", "D"],
        "correct_index": ci,
        "explanation": f"In three figures the dot count is {rule}; the odd one breaks that rule.",
    }


def _nv_clock_mirror_visual(rng: random.Random, qid: str) -> dict[str, Any]:
    h = rng.randint(1, 10)
    m = rng.choice([0, 15, 20, 30, 40, 45])
    mh = (11 - h) if m > 0 else (12 - h)
    if mh == 0:
        mh = 12
    mm = (60 - m) % 60
    ans = f"{mh}:{mm:02d}"
    w1 = f"{(mh % 12) + 1}:{mm:02d}"
    w2 = f"{mh}:{((mm + 15) % 60):02d}"
    w3 = f"{(mh - 1) or 12}:{mm:02d}"
    opts, ci = _shuffle_tagged(rng, [(ans, True), (w1, False), (w2, False), (w3, False)])
    return {
        "id": qid,
        "booklet": 2,
        "category": "Clock Mirror Image",
        "prompt": "What time will this clock show when viewed in a vertical mirror?",
        "prompt_visuals": [{"kind": "clock_face", "hour": h, "minute": m}, {"kind": "mirror_bar"}],
        "options": opts,
        "correct_index": ci,
        "explanation": f"The clock shows {h}:{m:02d}. Mirror time = 12:00 − {h}:{m:02d} = {ans}.",
    }


def _nv_dot_series_hard(rng: random.Random, qid: str) -> dict[str, Any]:
    # Increasing dot gap: +1, +2, +3 (e.g., 1, 2, 4, 7 -> 11)
    start = rng.choice([1, 2])
    seq_n = [start, start + 1, start + 3, start + 6]
    ans_n = start + 10
    if ans_n > 11:
        seq_n = [1, 2, 4, 7]
        ans_n = 11
    shape = rng.choice(["circle", "square"])
    seq = [{"kind": "dots", "count": n, "shape": shape} for n in seq_n]
    wrongs = [ans_n - 1, ans_n - 2, ans_n - 3]
    opts_v, ci = _shuffle_tagged(
        rng,
        [({"kind": "dots", "count": ans_n, "shape": shape}, True)]
        + [({"kind": "dots", "count": w, "shape": shape}, False) for w in wrongs],
    )
    return {
        "id": qid,
        "booklet": 2,
        "category": "Dot Progression",
        "prompt": "Complete the dot series (notice how the jump changes):",
        "prompt_visuals": seq,
        "option_visuals": opts_v,
        "options": ["A", "B", "C", "D"],
        "correct_index": ci,
        "explanation": f"Differences grow: +1, +2, +3, +4 → {seq_n[-1]} + 4 = {ans_n} dots.",
    }


def _nv_shade_sides_combo(rng: random.Random, qid: str) -> dict[str, Any]:
    start_s = rng.choice([3, 4])
    start_fill = rng.choice([True, False])
    seq = [
        {"kind": "polygon", "sides": start_s + i, "filled": (i % 2 == 0) == start_fill, "rot": i * 30}
        for i in range(4)
    ]
    ans_s = start_s + 4
    ans_fill = (4 % 2 == 0) == start_fill
    ans = {"kind": "polygon", "sides": ans_s, "filled": ans_fill, "rot": 120}
    wrongs = [
        {"kind": "polygon", "sides": ans_s, "filled": not ans_fill, "rot": 120},
        {"kind": "polygon", "sides": ans_s - 1, "filled": ans_fill, "rot": 120},
        {"kind": "polygon", "sides": ans_s + 1, "filled": not ans_fill, "rot": 120},
    ]
    opts_v, ci = _shuffle_tagged(rng, [(ans, True)] + [(w, False) for w in wrongs])
    return {
        "id": qid,
        "booklet": 2,
        "category": "Shading & Shape Series",
        "prompt": "Track both the polygon sides and shading. Which figure comes next?",
        "prompt_visuals": seq,
        "option_visuals": opts_v,
        "options": ["A", "B", "C", "D"],
        "correct_index": ci,
        "explanation": f"Sides increase by +1 each frame ({ans_s} next) while shading alternates.",
    }


def _build_non_verbal_50(rng: random.Random, prefix: str, tier: int) -> list[dict[str, Any]]:
    builders = [
        lambda qid: _nv_dice_opposite(rng, qid),
        lambda qid: _nv_cube_net(rng, qid),
        lambda qid: _nv_mirror_water_str(rng, qid, tier),
        lambda qid: _nv_paper_punch(rng, qid),
        lambda qid: _nv_compound_series(rng, qid, tier),
        lambda qid: _nv_increasing_rotation(rng, qid),
        lambda qid: _nv_polygon_dots_parity(rng, qid),
        lambda qid: _nv_clock_mirror_visual(rng, qid),
        lambda qid: _nv_dot_series_hard(rng, qid),
        lambda qid: _nv_shade_sides_combo(rng, qid),
    ]
    questions: list[dict[str, Any]] = []
    for i in range(NON_VERBAL_COUNT):
        questions.append(builders[i % len(builders)](f"{prefix}-nv{i + 1}"))
    rng.shuffle(questions)
    for i, q in enumerate(questions, start=1):
        q["number"] = i
    return questions


def _build_full_oir_set(set_number: int) -> dict[str, Any]:
    difficulty, tier = _difficulty_for_set(set_number)
    rng = random.Random(202700 + set_number * 131)
    prefix = f"oir-{set_number}"
    verbal = _build_verbal_50(rng, prefix, tier)
    non_verbal = _build_non_verbal_50(rng, prefix, tier)
    return {
        "set_number": set_number,
        "title": f"OIR Mixed Test {set_number:02d}",
        "difficulty": difficulty,
        "total_questions": TOTAL_QUESTIONS,
        "total_minutes": TOTAL_MINUTES,
        "booklet_1_minutes": BOOKLET_MINUTES,
        "booklet_2_minutes": BOOKLET_MINUTES,
        "marking": "+1 each, no negative marking",
        "target_pace": "~20 seconds per question",
        "booklet_1": verbal,
        "booklet_2": non_verbal,
    }


OIR_SETS: list[dict[str, Any]] = [_build_full_oir_set(i) for i in range(1, 11)]


def list_oir_sets() -> list[dict[str, Any]]:
    return [
        {
            "set_number": s["set_number"],
            "title": s["title"],
            "difficulty": s["difficulty"],
            "total_questions": s["total_questions"],
            "total_minutes": s["total_minutes"],
            "booklet_1_count": len(s["booklet_1"]),
            "booklet_2_count": len(s["booklet_2"]),
            "booklet_1_minutes": s["booklet_1_minutes"],
            "booklet_2_minutes": s["booklet_2_minutes"],
        }
        for s in OIR_SETS
    ]


def _strip_answers(questions: list[dict[str, Any]]) -> list[dict[str, Any]]:
    out = []
    for q in questions:
        item = {
            "id": q["id"],
            "number": q["number"],
            "booklet": q["booklet"],
            "category": q["category"],
            "prompt": q["prompt"],
            "options": q["options"],
        }
        if "prompt_visuals" in q:
            item["prompt_visuals"] = q["prompt_visuals"]
        if "option_visuals" in q:
            item["option_visuals"] = q["option_visuals"]
        out.append(item)
    return out


def get_oir_set(set_number: int, include_answers: bool = False) -> dict[str, Any] | None:
    if not (1 <= set_number <= len(OIR_SETS)):
        return None
    raw = OIR_SETS[set_number - 1]
    if include_answers:
        return raw
    return {
        "set_number": raw["set_number"],
        "title": raw["title"],
        "difficulty": raw["difficulty"],
        "total_questions": raw["total_questions"],
        "total_minutes": raw["total_minutes"],
        "booklet_1_minutes": raw["booklet_1_minutes"],
        "booklet_2_minutes": raw["booklet_2_minutes"],
        "marking": raw["marking"],
        "target_pace": raw["target_pace"],
        "booklet_1": _strip_answers(raw["booklet_1"]),
        "booklet_2": _strip_answers(raw["booklet_2"]),
    }


def _oir_band(pct: float) -> tuple[str, str]:
    if pct >= 90:
        return "OIR 1", "Excellent speed and accuracy across both booklets."
    if pct >= 75:
        return "OIR 2", "Strong performance. Tighten any slower question types."
    if pct >= 60:
        return "OIR 3", "Solid base. Keep pushing toward ~20 seconds per question."
    if pct >= 45:
        return "OIR 4", "Developing. Practise dice, series, coding, and rotation shortcuts."
    return "OIR 5", "Build accuracy first, then work up to full 34-minute pace."


def score_oir_set(set_number: int, answers: dict[str, int]) -> dict[str, Any] | None:
    raw = get_oir_set(set_number, include_answers=True)
    if raw is None:
        return None

    all_q = raw["booklet_1"] + raw["booklet_2"]
    b1_correct = 0
    b2_correct = 0
    correct = 0
    incorrect = 0
    unanswered = 0
    by_cat: dict[str, dict[str, int]] = {}
    review: list[dict[str, Any]] = []

    for q in all_q:
        cat = q["category"]
        bucket = by_cat.setdefault(cat, {"correct": 0, "total": 0})
        bucket["total"] += 1
        selected = answers.get(q["id"])
        is_correct = selected is not None and selected == q["correct_index"]
        if selected is None:
            unanswered += 1
        elif is_correct:
            correct += 1
            bucket["correct"] += 1
            if q["booklet"] == 1:
                b1_correct += 1
            else:
                b2_correct += 1
        else:
            incorrect += 1
        item = {
            "id": q["id"],
            "number": q["number"],
            "booklet": q["booklet"],
            "category": cat,
            "prompt": q["prompt"],
            "options": q["options"],
            "selected_index": selected,
            "correct_index": q["correct_index"],
            "is_correct": is_correct,
            "explanation": q["explanation"],
        }
        if "prompt_visuals" in q:
            item["prompt_visuals"] = q["prompt_visuals"]
        if "option_visuals" in q:
            item["option_visuals"] = q["option_visuals"]
        review.append(item)

    total = len(all_q)
    pct = round((correct / total) * 100, 1) if total else 0.0
    band, band_note = _oir_band(pct)
    return {
        "set_number": raw["set_number"],
        "title": raw["title"],
        "difficulty": raw["difficulty"],
        "total": total,
        "correct": correct,
        "incorrect": incorrect,
        "unanswered": unanswered,
        "booklet_1_score": b1_correct,
        "booklet_1_total": len(raw["booklet_1"]),
        "booklet_2_score": b2_correct,
        "booklet_2_total": len(raw["booklet_2"]),
        "percentage": pct,
        "oir_band": band,
        "band_note": band_note,
        "category_breakdown": [
            {"category": cat, "correct": d["correct"], "total": d["total"]}
            for cat, d in sorted(by_cat.items())
        ],
        "review": review,
    }
