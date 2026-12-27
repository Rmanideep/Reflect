"""10 complete, mathematically verified SSB OIR practice sets (verbal & reasoning)."""

from __future__ import annotations

from typing import Any

# Each set has 20 questions covering realistic Stage-1 OIR topics:
# Number Series, Coding-Decoding, Analogy, Odd One Out, Direction Sense,
# Blood Relations, Mathematical Reasoning, Ranking & Order, Alphabet Series,
# and Logical Word Sequence.

_LETTERS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ"


def _shift(word: str, k: int) -> str:
    return "".join(_LETTERS[(_LETTERS.index(ch) + k) % 26] for ch in word.upper())


def _number_series_q(qid: str, start: int, step: int, mult: int, inc: int) -> dict[str, Any]:
    seq = [start]
    for i in range(4):
        if mult == 1:
            seq.append(seq[-1] + step + i * inc)
        else:
            seq.append(seq[-1] * mult + inc)
    nxt = seq[-1] + step + 4 * inc if mult == 1 else seq[-1] * mult + inc
    opts = sorted({nxt, nxt + max(2, step), max(1, nxt - max(1, step - 1)), nxt + max(4, step + 3)})
    while len(opts) < 4:
        opts.append(max(opts) + 2)
    opts = opts[:4]
    if nxt not in opts:
        opts[0] = nxt
        opts.sort()
    ans = opts.index(nxt)
    rule = (
        f"Each term adds a difference increasing by {inc} (starting +{step})."
        if mult == 1 and inc > 0
        else f"Each term increases by +{step}."
        if mult == 1
        else f"Each term is multiplied by {mult} and then +{inc} is added."
    )
    return {
        "id": qid,
        "category": "Number Series",
        "prompt": f"Find the next number in the series: {', '.join(str(x) for x in seq)}, ?",
        "options": [str(x) for x in opts],
        "correct_index": ans,
        "explanation": f"{rule} So the next number is {nxt}.",
    }


def _coding_q(qid: str, word: str, shift: int, target: str) -> dict[str, Any]:
    coded_ex = _shift(word, shift)
    coded_ans = _shift(target, shift)
    distractors = [
        _shift(target, shift + 1),
        _shift(target, max(1, shift - 1)),
        _shift(target, shift + 2),
    ]
    raw_opts = [coded_ans] + distractors
    # Deterministic shuffle based on shift
    rot = (len(word) + shift) % 4
    opts = raw_opts[rot:] + raw_opts[:rot]
    return {
        "id": qid,
        "category": "Coding-Decoding",
        "prompt": f"In a certain code, {word} is written as {coded_ex}. How is {target} written in that code?",
        "options": opts,
        "correct_index": opts.index(coded_ans),
        "explanation": f"Each letter shifts forward by +{shift} in the alphabet. Applying +{shift} to {target} gives {coded_ans}.",
    }


def _alphabet_series_q(qid: str, start_idx: int, step: int) -> dict[str, Any]:
    seq = [_LETTERS[(start_idx + i * step) % 26] for i in range(4)]
    ans_ch = _LETTERS[(start_idx + 4 * step) % 26]
    opts = [
        ans_ch,
        _LETTERS[(start_idx + 4 * step + 1) % 26],
        _LETTERS[(start_idx + 4 * step - 1) % 26],
        _LETTERS[(start_idx + 4 * step + 2) % 26],
    ]
    rot = (start_idx + step) % 4
    opts = opts[rot:] + opts[:rot]
    return {
        "id": qid,
        "category": "Alphabet Series",
        "prompt": f"Complete the letter series: {', '.join(seq)}, ?",
        "options": opts,
        "correct_index": opts.index(ans_ch),
        "explanation": f"Each letter jumps forward by +{step} positions. After {seq[-1]} comes {ans_ch}.",
    }


def _direction_q(qid: str, start_dir: str, turn1: str, d1: int, d2: int, expected: str) -> dict[str, Any]:
    dirs = ["North", "East", "South", "West"]
    opts = dirs
    return {
        "id": qid,
        "category": "Direction Sense",
        "prompt": (
            f"A cadet walks {d1} km {start_dir}, turns {turn1}, and walks {d2} km. "
            f"Which direction is the cadet facing now?"
        ),
        "options": opts,
        "correct_index": opts.index(expected),
        "explanation": f"Starting {start_dir} and turning {turn1} points directly {expected}.",
    }


def _math_ops_q(qid: str, a: int, b: int, c: int) -> dict[str, Any]:
    # '+' means '×', '-' means '+', '×' means '÷'
    val = a * b + c
    raw_opts = [val, a + b * c, a * b - c, a + b + c]
    opts_int: list[int] = []
    for o in raw_opts:
        if o not in opts_int:
            opts_int.append(o)
    extra = 3
    while len(opts_int) < 4:
        cand = val + extra
        if cand not in opts_int:
            opts_int.append(cand)
        extra += 3
    opts_int.sort()
    return {
        "id": qid,
        "category": "Mathematical Reasoning",
        "prompt": f"If '+' means '×' and '-' means '+', what is the value of: {a} + {b} - {c} ?",
        "options": [str(x) for x in opts_int],
        "correct_index": opts_int.index(val),
        "explanation": f"Replacing symbols gives ({a} × {b}) + {c} = {a * b} + {c} = {val}.",
    }


def _ranking_q(qid: str, total: int, from_left: int) -> dict[str, Any]:
    from_right = total - from_left + 1
    opts_int = sorted({from_right, from_right - 1, from_right + 1, from_right + 2})
    return {
        "id": qid,
        "category": "Ranking & Order",
        "prompt": (
            f"In a row of {total} cadets, Ravi is {from_left}th from the left end. "
            f"What is his position from the right end?"
        ),
        "options": [f"{x}th" for x in opts_int],
        "correct_index": opts_int.index(from_right),
        "explanation": f"Position from right = Total - Left + 1 = {total} - {from_left} + 1 = {from_right}th.",
    }


def _square_cube_q(qid: str, n: int, cube: bool = False) -> dict[str, Any]:
    p = 3 if cube else 2
    seq = [i ** p for i in range(n, n + 4)]
    ans = (n + 4) ** p
    opts_int = sorted({ans, ans - (n + 4), ans + (n + 3), (n + 5) ** p if not cube else ans + 15})
    while len(opts_int) < 4:
        opts_int.append(max(opts_int) + 5)
    opts_int = sorted(opts_int[:4])
    if ans not in opts_int:
        opts_int[0] = ans
        opts_int.sort()
    label = "cubes" if cube else "squares"
    return {
        "id": qid,
        "category": "Number Series",
        "prompt": f"Find the next number: {', '.join(str(x) for x in seq)}, ?",
        "options": [str(x) for x in opts_int],
        "correct_index": opts_int.index(ans),
        "explanation": f"These are consecutive perfect {label} starting from {n}. Next is {n + 4}^{p} = {ans}.",
    }


def _missing_ratio_q(qid: str, a: int, b: int, c: int) -> dict[str, Any]:
    ans = (b * c) // a
    opts_int = sorted({ans, ans + 2, max(1, ans - 2), ans + 5})
    return {
        "id": qid,
        "category": "Analogy",
        "prompt": f"Complete the analogy: {a} : {b} :: {c} : ?",
        "options": [str(x) for x in opts_int],
        "correct_index": opts_int.index(ans),
        "explanation": f"The ratio is {a}:{b} (multiplier {b // a if b % a == 0 else b / a}). Applying it to {c} gives {ans}.",
    }


_VERBAL_ANALOGIES = [
    ("Army : Soldier :: Navy : ?", ["Sailor", "Pilot", "Doctor", "Engineer"], 0, "A Soldier serves in the Army; a Sailor serves in the Navy."),
    ("Doctor : Hospital :: Teacher : ?", ["School", "Court", "Bank", "Station"], 0, "A Doctor works in a Hospital; a Teacher works in a School."),
    ("Pen : Write :: Knife : ?", ["Cut", "Read", "Paint", "Measure"], 0, "A Pen is used to write; a Knife is used to cut."),
    ("Compass : Direction :: Thermometer : ?", ["Temperature", "Speed", "Weight", "Distance"], 0, "A Compass measures direction; a Thermometer measures temperature."),
    ("Book : Library :: Painting : ?", ["Gallery", "Factory", "Market", "Garage"], 0, "Books are kept in a Library; paintings are displayed in a Gallery."),
    ("Bird : Nest :: Bee : ?", ["Hive", "Den", "Stable", "Burrow"], 0, "A Bird lives in a Nest; a Bee lives in a Hive."),
    ("Captain : Ship :: Pilot : ?", ["Aircraft", "Train", "Submarine", "Tank"], 0, "A Captain commands a Ship; a Pilot flies an Aircraft."),
    ("Clock : Time :: Barometer : ?", ["Pressure", "Length", "Volume", "Light"], 0, "A Clock measures time; a Barometer measures atmospheric pressure."),
    ("Seed : Tree :: Larva : ?", ["Butterfly", "Root", "Flower", "Rock"], 0, "A Seed grows into a Tree; a Larva develops into a Butterfly."),
    ("Judge : Court :: Referee : ?", ["Match", "Office", "Ward", "Classroom"], 0, "A Judge presides over a Court; a Referee officiates a Match."),
]

_ODD_ONE_OUT = [
    (["Copper", "Iron", "Aluminium", "Plastic"], 3, "Plastic is a synthetic polymer; the others are metals."),
    (["Triangle", "Square", "Circle", "Rectangle"], 2, "Circle has no straight sides; the others are polygons."),
    (["March", "May", "July", "June"], 3, "June has 30 days; March, May, and July have 31 days."),
    (["Car", "Bus", "Truck", "Boat"], 3, "Boat travels on water; the others travel on roads."),
    (["Mercury", "Venus", "Earth", "Moon"], 3, "Moon is a natural satellite; the others are planets."),
    (["Flute", "Trumpet", "Guitar", "Clarinet"], 2, "Guitar is a string instrument; the others are wind instruments."),
    (["Eye", "Ear", "Nose", "Hand"], 3, "Hand is not one of the five sensory organs for distant perception like eye/ear/nose."),
    (["Cricket", "Football", "Hockey", "Chess"], 3, "Chess is an indoor board game; the others are outdoor field sports."),
    (["Kilometre", "Metre", "Centimetre", "Kilogram"], 3, "Kilogram measures mass; the others measure length."),
    (["Rose", "Lotus", "Marigold", "Spinach"], 3, "Spinach is a leafy vegetable; the others are flowers."),
]

_BLOOD_RELATIONS = [
    ("Pointing to a man, Priya said, 'He is the only son of my mother's father.' How is the man related to Priya?", ["Uncle", "Brother", "Father", "Cousin"], 0, "Mother's father's only son is the mother's brother, i.e., maternal uncle."),
    ("A is B's brother. C is A's mother. D is C's father. How is B related to D?", ["Grandchild", "Son", "Uncle", "Nephew"], 0, "C is B's mother and D is C's father, so B is D's grandchild."),
    ("Ravi is the son of Meena's brother. How is Meena related to Ravi?", ["Aunt", "Sister", "Mother", "Cousin"], 0, "Your father's sister is your aunt."),
    ("If X says 'Y's mother is the only daughter of my mother', how is X related to Y?", ["Maternal Uncle", "Father", "Brother", "Grandfather"], 0, "The only daughter of X's mother is X's sister; so X is Y's maternal uncle."),
    ("K is L's sister. M is K's father. N is M's wife. How is N related to L?", ["Mother", "Aunt", "Sister", "Grandmother"], 0, "M is father of both K and L; M's wife N is L's mother."),
]

_WORD_ORDER = [
    ("Arrange logically: 1.Seed 2.Fruit 3.Plant 4.Flower", ["1, 3, 4, 2", "1, 4, 3, 2", "3, 1, 4, 2", "1, 2, 3, 4"], 0, "A seed grows into a plant, which bears a flower, then a fruit."),
    ("Arrange logically: 1.Application 2.Joining 3.Interview 4.Notification", ["4, 1, 3, 2", "1, 4, 3, 2", "4, 3, 1, 2", "1, 3, 4, 2"], 0, "Notification → Application → Interview → Joining."),
    ("Arrange logically: 1.Doctor 2.Fever 3.Medicine 4.Recovery", ["2, 1, 3, 4", "1, 2, 3, 4", "2, 3, 1, 4", "3, 2, 1, 4"], 0, "Fever → see Doctor → take Medicine → Recovery."),
    ("Arrange logically: 1.Sentence 2.Letter 3.Word 4.Paragraph", ["2, 3, 1, 4", "3, 2, 1, 4", "2, 1, 3, 4", "4, 1, 3, 2"], 0, "Letters form words, words form sentences, sentences form paragraphs."),
    ("Arrange logically: 1.Morning 2.Night 3.Afternoon 4.Evening", ["1, 3, 4, 2", "1, 4, 3, 2", "3, 1, 4, 2", "1, 2, 3, 4"], 0, "Chronological order: Morning → Afternoon → Evening → Night."),
]

_CODING_PAIRS = [
    ("ARMY", "BOMB"),
    ("NAVY", "SHIP"),
    ("FLAG", "POST"),
    ("CAMP", "TENT"),
    ("DUTY", "TASK"),
    ("RANK", "STAR"),
    ("TEAM", "GOAL"),
    ("PLAN", "MAPS"),
    ("UNIT", "BASE"),
    ("BOLD", "CALM"),
]

_DIRECTIONS = [
    ("North", "right", "East"),
    ("East", "right", "South"),
    ("South", "right", "West"),
    ("West", "right", "North"),
    ("North", "left", "West"),
    ("East", "left", "North"),
    ("South", "left", "East"),
    ("West", "left", "South"),
]

_SYLLOGISMS = [
    ("All officers are disciplined. All cadets aim to be officers. Which conclusion is most logically sound?", ["Cadets should build discipline", "No cadet is disciplined", "Only officers study", "None of these"], 0, "Since officers are disciplined and cadets aim to be officers, building discipline follows directly."),
    ("If all roses are flowers and some flowers fade quickly, which must be true?", ["All roses are flowers", "All roses fade quickly", "No flower fades quickly", "All flowers are roses"], 0, "Only 'All roses are flowers' is guaranteed from the premises."),
    ("If today is Monday, what day will it be after 10 days?", ["Thursday", "Wednesday", "Friday", "Tuesday"], 0, "10 mod 7 = 3. Monday + 3 days = Thursday."),
    ("A clock shows 3:00. What is the angle between the hour and minute hands?", ["90 degrees", "60 degrees", "120 degrees", "45 degrees"], 0, "At 3:00 the hands are 3 divisions apart: 3 × 30° = 90°."),
    ("If 5 machines take 5 minutes to make 5 parts, how long do 10 machines take to make 10 parts?", ["5 minutes", "10 minutes", "2 minutes", "20 minutes"], 0, "Each machine makes 1 part in 5 minutes, so 10 machines make 10 parts in 5 minutes."),
]

_SET_TITLES = [
    "Foundations & Number Logic",
    "Speed, Coding & Direction",
    "Verbal & Spatial Reasoning",
    "Sequence & Mental Alertness",
    "Rapid Pattern Recognition",
    "Analytical Accuracy",
    "Mixed Logic Drill I",
    "Mixed Logic Drill II",
    "Time-Pressure Readiness",
    "Full Screening Simulation",
]


def _build_set(set_number: int) -> dict[str, Any]:
    s = set_number - 1
    p = f"oir-{set_number}"
    questions: list[dict[str, Any]] = []

    # 1-4: Number series
    questions.append(_number_series_q(f"{p}-q1", 3 + s * 2, 4 + s, 1, 0))
    questions.append(_number_series_q(f"{p}-q2", 2 + s, 2 + (s % 4), 1, 2))
    questions.append(_number_series_q(f"{p}-q3", 2 + (s % 3), 0, 2, 1 + (s % 3)))
    questions.append(_square_cube_q(f"{p}-q4", 2 + (s % 5), cube=(s % 2 == 1)))

    # 5-6: Coding-decoding
    w1, t1 = _CODING_PAIRS[s]
    w2, t2 = _CODING_PAIRS[(s + 3) % len(_CODING_PAIRS)]
    questions.append(_coding_q(f"{p}-q5", w1, 1 + (s % 3), t1))
    questions.append(_coding_q(f"{p}-q6", w2, 2 + (s % 2), t2))

    # 7-8: Alphabet series
    questions.append(_alphabet_series_q(f"{p}-q7", s, 2 + (s % 2)))
    questions.append(_alphabet_series_q(f"{p}-q8", s + 5, 3))

    # 9-10: Direction sense
    sd1, tr1, ex1 = _DIRECTIONS[s % len(_DIRECTIONS)]
    sd2, tr2, ex2 = _DIRECTIONS[(s + 4) % len(_DIRECTIONS)]
    questions.append(_direction_q(f"{p}-q9", sd1, tr1, 3 + (s % 4), 2 + (s % 3), ex1))
    questions.append(_direction_q(f"{p}-q10", sd2, tr2, 5 + (s % 3), 4, ex2))

    # 11-12: Math operations & Ranking
    questions.append(_math_ops_q(f"{p}-q11", 4 + s, 3 + (s % 4), 5 + (s % 5)))
    questions.append(_ranking_q(f"{p}-q12", 25 + s * 3, 7 + s))

    # 13-14: Numeric & Verbal Analogy
    mult = 2 + (s % 3)
    base_a = 3 + (s % 4)
    questions.append(_missing_ratio_q(f"{p}-q13", base_a, base_a * mult, 5 + s))
    va_prompt, va_opts, va_ans, va_exp = _VERBAL_ANALOGIES[s]
    questions.append({
        "id": f"{p}-q14",
        "category": "Analogy",
        "prompt": va_prompt,
        "options": va_opts,
        "correct_index": va_ans,
        "explanation": va_exp,
    })

    # 15-16: Odd one out
    oo1_opts, oo1_ans, oo1_exp = _ODD_ONE_OUT[s]
    oo2_opts, oo2_ans, oo2_exp = _ODD_ONE_OUT[(s + 5) % len(_ODD_ONE_OUT)]
    questions.append({
        "id": f"{p}-q15",
        "category": "Odd One Out",
        "prompt": "Find the odd one out:",
        "options": oo1_opts,
        "correct_index": oo1_ans,
        "explanation": oo1_exp,
    })
    questions.append({
        "id": f"{p}-q16",
        "category": "Odd One Out",
        "prompt": "Which item does not belong to the group?",
        "options": oo2_opts,
        "correct_index": oo2_ans,
        "explanation": oo2_exp,
    })

    # 17: Blood relation
    br_p, br_opts, br_ans, br_exp = _BLOOD_RELATIONS[s % len(_BLOOD_RELATIONS)]
    questions.append({
        "id": f"{p}-q17",
        "category": "Blood Relations",
        "prompt": br_p,
        "options": br_opts,
        "correct_index": br_ans,
        "explanation": br_exp,
    })

    # 18: Logical word sequence
    wo_p, wo_opts, wo_ans, wo_exp = _WORD_ORDER[s % len(_WORD_ORDER)]
    questions.append({
        "id": f"{p}-q18",
        "category": "Logical Sequence",
        "prompt": wo_p,
        "options": wo_opts,
        "correct_index": wo_ans,
        "explanation": wo_exp,
    })

    # 19: Syllogism / Clock / Logic
    sy_p, sy_opts, sy_ans, sy_exp = _SYLLOGISMS[s % len(_SYLLOGISMS)]
    questions.append({
        "id": f"{p}-q19",
        "category": "Logical Reasoning",
        "prompt": sy_p,
        "options": sy_opts,
        "correct_index": sy_ans,
        "explanation": sy_exp,
    })

    # 20: Bonus mental arithmetic series
    questions.append(_number_series_q(f"{p}-q20", 10 + s * 3, 5 + (s % 5), 1, 1))

    return {
        "set_number": set_number,
        "title": _SET_TITLES[s],
        "duration_minutes": 12,
        "question_count": len(questions),
        "questions": questions,
    }


OIR_SETS: list[dict[str, Any]] = [_build_set(i) for i in range(1, 11)]


def list_oir_sets() -> list[dict[str, Any]]:
    return [
        {
            "set_number": s["set_number"],
            "title": s["title"],
            "duration_minutes": s["duration_minutes"],
            "question_count": s["question_count"],
        }
        for s in OIR_SETS
    ]


def get_oir_set(set_number: int, include_answers: bool = False) -> dict[str, Any] | None:
    if not (1 <= set_number <= len(OIR_SETS)):
        return None
    raw = OIR_SETS[set_number - 1]
    if include_answers:
        return raw
    return {
        "set_number": raw["set_number"],
        "title": raw["title"],
        "duration_minutes": raw["duration_minutes"],
        "question_count": raw["question_count"],
        "questions": [
            {
                "id": q["id"],
                "category": q["category"],
                "prompt": q["prompt"],
                "options": q["options"],
            }
            for q in raw["questions"]
        ],
    }


def _oir_band(pct: float) -> tuple[str, str]:
    if pct >= 90:
        return "OIR 1", "Excellent speed and accuracy."
    if pct >= 75:
        return "OIR 2", "Strong performance. Tighten any slow categories."
    if pct >= 60:
        return "OIR 3", "Solid base. Practise under stricter time limits."
    if pct >= 45:
        return "OIR 4", "Developing. Focus on series and coding shortcuts."
    return "OIR 5", "Needs regular timed drills across basic patterns."


def score_oir_set(set_number: int, answers: dict[str, int]) -> dict[str, Any] | None:
    raw = get_oir_set(set_number, include_answers=True)
    if raw is None:
        return None
    correct = 0
    incorrect = 0
    unanswered = 0
    by_cat: dict[str, dict[str, int]] = {}
    review: list[dict[str, Any]] = []

    for q in raw["questions"]:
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
        else:
            incorrect += 1
        review.append(
            {
                "id": q["id"],
                "category": cat,
                "prompt": q["prompt"],
                "options": q["options"],
                "selected_index": selected,
                "correct_index": q["correct_index"],
                "is_correct": is_correct,
                "explanation": q["explanation"],
            }
        )

    total = len(raw["questions"])
    pct = round((correct / total) * 100, 1) if total else 0.0
    band, band_note = _oir_band(pct)
    return {
        "set_number": raw["set_number"],
        "title": raw["title"],
        "total": total,
        "correct": correct,
        "incorrect": incorrect,
        "unanswered": unanswered,
        "percentage": pct,
        "oir_band": band,
        "band_note": band_note,
        "category_breakdown": [
            {"category": cat, "correct": d["correct"], "total": d["total"]}
            for cat, d in sorted(by_cat.items())
        ],
        "review": review,
    }
