"""Official single-standard SSB OIR tests: 2 back-to-back booklets (no break).

Booklet 1: Verbal Reasoning (50 MCQs, 17 minutes)
Booklet 2: Non-Verbal Reasoning (50 MCQs, 17 minutes) — crisp SVG vector specs
Total: 100 questions, 34 minutes active test time, +1 each, no negative marking (~20s/question).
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


def _shift(word: str, k: int) -> str:
    return "".join(_LETTERS[(_LETTERS.index(ch) + k) % 26] for ch in word.upper())


# ---------------- Verbal Generators ----------------

def _v_number_series(rng: random.Random, qid: str) -> dict[str, Any]:
    kind = rng.choice(["arith", "inc_diff", "mult_add", "square", "alt"])
    if kind == "arith":
        a, d = rng.randint(2, 25), rng.randint(3, 13)
        seq = [a + i * d for i in range(5)]
        ans = a + 5 * d
        exp = f"Constant difference of +{d}. {seq[-1]} + {d} = {ans}."
    elif kind == "inc_diff":
        a, d, inc = rng.randint(1, 15), rng.randint(2, 6), rng.randint(1, 4)
        seq = [a]
        for i in range(4):
            seq.append(seq[-1] + d + i * inc)
        ans = seq[-1] + d + 4 * inc
        exp = f"Differences start at +{d} and grow by +{inc} each step. Next difference is +{d + 4 * inc}, giving {ans}."
    elif kind == "mult_add":
        a, m, c = rng.randint(1, 5), rng.choice([2, 3]), rng.randint(1, 4)
        seq = [a]
        for _ in range(4):
            seq.append(seq[-1] * m + c)
        ans = seq[-1] * m + c
        exp = f"Each term follows ×{m} + {c}. {seq[-1]} × {m} + {c} = {ans}."
    elif kind == "square":
        n = rng.randint(2, 10)
        offset = rng.choice([0, 1, -1])
        seq = [(n + i) ** 2 + offset for i in range(4)]
        ans = (n + 4) ** 2 + offset
        label = "n²" if offset == 0 else (f"n² + {offset}" if offset > 0 else f"n² − {abs(offset)}")
        exp = f"Pattern is {label} starting at n = {n}. For n = {n + 4}, value is {ans}."
    else:
        a, b = rng.randint(5, 20), rng.randint(30, 55)
        da, db = rng.randint(2, 5), rng.randint(2, 5)
        seq = [a, b, a + da, b - db, a + 2 * da]
        ans = b - 2 * db
        exp = f"Alternating series: odd terms +{da}, even terms −{db}. Next even term is {b - db} − {db} = {ans}."

    distractors: set[int] = set()
    for delta in (rng.randint(1, 4), -rng.randint(1, 4), rng.randint(5, 11), -rng.randint(5, 9)):
        cand = ans + delta
        if cand > 0 and cand != ans:
            distractors.add(cand)
    opts_int = [ans] + list(distractors)[:3]
    while len(opts_int) < 4:
        cand = max(opts_int) + rng.randint(2, 5)
        if cand not in opts_int:
            opts_int.append(cand)
    opts_int.sort()
    return {
        "id": qid,
        "booklet": 1,
        "category": "Number Series",
        "prompt": f"Find the next number: {', '.join(str(x) for x in seq)}, ?",
        "options": [str(x) for x in opts_int],
        "correct_index": opts_int.index(ans),
        "explanation": exp,
    }


_WORD_BANK = [
    "ARMY", "NAVY", "SHIP", "FLAG", "POST", "CAMP", "TENT", "DUTY", "TASK", "RANK",
    "STAR", "TEAM", "GOAL", "PLAN", "MAPS", "UNIT", "BASE", "BOLD", "CALM", "CORE",
    "FORT", "GATE", "HELP", "IRON", "JEEP", "LEAD", "MIND", "MODE", "NOTE", "PACE",
    "PATH", "PEAK", "ROLE", "SAFE", "SIGN", "TIME", "TOUR", "VIEW", "WORK", "ZONE",
]


def _v_coding(rng: random.Random, qid: str) -> dict[str, Any]:
    w1, w2 = rng.sample(_WORD_BANK, 2)
    shift = rng.randint(1, 5)
    ex = _shift(w1, shift)
    ans = _shift(w2, shift)
    opts_set = [ans]
    for s2 in (shift + 1, shift - 1 if shift > 1 else shift + 2, shift + 3):
        c = _shift(w2, s2)
        if c not in opts_set:
            opts_set.append(c)
    while len(opts_set) < 4:
        opts_set.append(_shift(w2, shift + len(opts_set) + 2))
    rng.shuffle(opts_set)
    return {
        "id": qid,
        "booklet": 1,
        "category": "Coding-Decoding",
        "prompt": f"If {w1} is coded as {ex}, how is {w2} coded in the same language?",
        "options": opts_set,
        "correct_index": opts_set.index(ans),
        "explanation": f"Each letter shifts +{shift} forward in the alphabet. {w2} → {ans}.",
    }


def _v_alpha_series(rng: random.Random, qid: str) -> dict[str, Any]:
    start = rng.randint(0, 12)
    step = rng.randint(2, 5)
    seq = [_LETTERS[(start + i * step) % 26] for i in range(4)]
    ans = _LETTERS[(start + 4 * step) % 26]
    opts = [ans]
    for off in (1, -1, 2, 3, -2):
        c = _LETTERS[(start + 4 * step + off) % 26]
        if c not in opts:
            opts.append(c)
        if len(opts) == 4:
            break
    rng.shuffle(opts)
    return {
        "id": qid,
        "booklet": 1,
        "category": "Alphabet Series",
        "prompt": f"Complete the series: {', '.join(seq)}, ?",
        "options": opts,
        "correct_index": opts.index(ans),
        "explanation": f"Each letter advances +{step} places. After {seq[-1]} comes {ans}.",
    }


def _v_direction(rng: random.Random, qid: str) -> dict[str, Any]:
    dirs = ["North", "East", "South", "West"]
    idx = rng.randint(0, 3)
    d1, d2 = rng.randint(2, 9), rng.randint(2, 9)
    t1 = rng.choice(["right", "left"])
    t2 = rng.choice(["right", "left"])
    delta1 = 1 if t1 == "right" else -1
    delta2 = 1 if t2 == "right" else -1
    final_dir = dirs[(idx + delta1 + delta2) % 4]
    return {
        "id": qid,
        "booklet": 1,
        "category": "Direction Sense",
        "prompt": (
            f"A cadet walks {d1} km {dirs[idx]}, turns {t1} and walks {d2} km, "
            f"then turns {t2} again. Which direction is the cadet facing?"
        ),
        "options": dirs,
        "correct_index": dirs.index(final_dir),
        "explanation": (
            f"Start {dirs[idx]} → turn {t1} ({dirs[(idx + delta1) % 4]}) → "
            f"turn {t2} ({final_dir})."
        ),
    }


def _v_math_ops(rng: random.Random, qid: str) -> dict[str, Any]:
    a, b, c = rng.randint(3, 12), rng.randint(2, 9), rng.randint(2, 18)
    ans = a * b + c
    cands = [ans, a + b * c, a * b - c, a + b + c, ans + 4]
    opts_int: list[int] = []
    for v in cands:
        if v >= 0 and v not in opts_int:
            opts_int.append(v)
    while len(opts_int) < 4:
        opts_int.append(max(opts_int) + 3)
    opts_int = sorted(opts_int[:4])
    if ans not in opts_int:
        opts_int[0] = ans
        opts_int.sort()
    return {
        "id": qid,
        "booklet": 1,
        "category": "Mathematical Operations",
        "prompt": f"If '+' means '×' and '−' means '+', find the value of: {a} + {b} − {c}",
        "options": [str(x) for x in opts_int],
        "correct_index": opts_int.index(ans),
        "explanation": f"Substituting symbols gives ({a} × {b}) + {c} = {a * b} + {c} = {ans}.",
    }


def _v_ranking(rng: random.Random, qid: str) -> dict[str, Any]:
    total = rng.randint(22, 65)
    left = rng.randint(5, total - 5)
    right = total - left + 1
    opts_int = sorted([right, right - 1, right + 1, right + 2])
    return {
        "id": qid,
        "booklet": 1,
        "category": "Ranking & Order",
        "prompt": f"In a queue of {total} candidates, Ankit is {left}th from the left. What is his rank from the right?",
        "options": [f"{x}th" for x in opts_int],
        "correct_index": opts_int.index(right),
        "explanation": f"Rank from right = Total − Left + 1 = {total} − {left} + 1 = {right}th.",
    }


def _v_num_analogy(rng: random.Random, qid: str) -> dict[str, Any]:
    a = rng.randint(3, 12)
    m = rng.randint(2, 5)
    c = rng.randint(4, 15)
    b = a * m
    ans = c * m
    opts_int = sorted({ans, ans + m, max(1, ans - m), ans + 2 * m})
    while len(opts_int) < 4:
        opts_int.append(max(opts_int) + 3)
    opts_int = sorted(opts_int[:4])
    return {
        "id": qid,
        "booklet": 1,
        "category": "Analogy",
        "prompt": f"{a} : {b} :: {c} : ?",
        "options": [str(x) for x in opts_int],
        "correct_index": opts_int.index(ans),
        "explanation": f"The second number is {m}× the first ({a} × {m} = {b}). So {c} × {m} = {ans}.",
    }


_VERBAL_ANALOGIES = [
    ("Army : Soldier :: Navy : ?", ["Sailor", "Pilot", "Driver", "Tailor"], 0, "A Soldier serves in the Army; a Sailor serves in the Navy."),
    ("Doctor : Hospital :: Teacher : ?", ["School", "Court", "Bank", "Port"], 0, "A Doctor works at a Hospital; a Teacher works at a School."),
    ("Pen : Write :: Knife : ?", ["Cut", "Paint", "Sing", "Measure"], 0, "A Pen writes; a Knife cuts."),
    ("Compass : Direction :: Thermometer : ?", ["Temperature", "Speed", "Weight", "Area"], 0, "A Compass shows direction; a Thermometer shows temperature."),
    ("Book : Library :: Painting : ?", ["Gallery", "Factory", "Station", "Garage"], 0, "Books belong in a Library; paintings in a Gallery."),
    ("Bird : Nest :: Bee : ?", ["Hive", "Stable", "Burrow", "Den"], 0, "A Bird lives in a Nest; a Bee in a Hive."),
    ("Captain : Ship :: Pilot : ?", ["Aircraft", "Bus", "Submarine", "Bridge"], 0, "A Captain leads a Ship; a Pilot flies an Aircraft."),
    ("Clock : Time :: Barometer : ?", ["Pressure", "Length", "Mass", "Light"], 0, "A Clock measures time; a Barometer measures pressure."),
    ("Seed : Tree :: Larva : ?", ["Butterfly", "Root", "Rock", "Soil"], 0, "A Seed becomes a Tree; a Larva becomes a Butterfly."),
    ("Judge : Court :: Referee : ?", ["Match", "Ward", "Office", "Shop"], 0, "A Judge presides over a Court; a Referee officiates a Match."),
    ("India : New Delhi :: Japan : ?", ["Tokyo", "Seoul", "Beijing", "Osaka"], 0, "Capital city relationship."),
    ("Brick : Wall :: Page : ?", ["Book", "Paper", "Ink", "Shelf"], 0, "Bricks form a Wall; pages form a Book."),
    ("Scissors : Cloth :: Saw : ?", ["Wood", "Water", "Glass", "Milk"], 0, "Scissors cut cloth; a saw cuts wood."),
    ("Ear : Sound :: Eye : ?", ["Light", "Smell", "Taste", "Touch"], 0, "Ears sense sound; eyes sense light."),
    ("Heart : Blood :: Lungs : ?", ["Air", "Food", "Light", "Sound"], 0, "The heart pumps blood; lungs exchange air."),
]

_ODD_WORDS = [
    (["Copper", "Iron", "Aluminium", "Plastic"], 3, "Plastic is not a metal."),
    (["Triangle", "Square", "Circle", "Rectangle"], 2, "Circle has no straight sides."),
    (["March", "May", "July", "June"], 3, "June has 30 days; the others have 31."),
    (["Car", "Bus", "Truck", "Boat"], 3, "Boat travels on water; the others on road."),
    (["Mercury", "Venus", "Earth", "Moon"], 3, "Moon is a satellite; the others are planets."),
    (["Flute", "Trumpet", "Guitar", "Clarinet"], 2, "Guitar is a string instrument; others are wind."),
    (["Cricket", "Football", "Hockey", "Chess"], 3, "Chess is an indoor board game."),
    (["Kilometre", "Metre", "Centimetre", "Kilogram"], 3, "Kilogram measures mass; others measure length."),
    (["Rose", "Lotus", "Marigold", "Spinach"], 3, "Spinach is a vegetable; others are flowers."),
    (["Square", "Cube", "Triangle", "Circle"], 1, "Cube is 3D; the others are 2D shapes."),
    (["January", "August", "October", "April"], 3, "April has 30 days; others have 31."),
    (["Tiger", "Lion", "Leopard", "Cow"], 3, "Cow is herbivorous; the others are big cats."),
    (["Rupee", "Dollar", "Euro", "Metre"], 3, "Metre is a unit of length, not currency."),
    (["North", "South", "East", "Up"], 3, "Up is vertical; the others are cardinal compass directions."),
    (["Hour", "Minute", "Second", "Litre"], 3, "Litre measures volume, not time."),
]

_BLOOD_REL = [
    ("Pointing to a man, Priya said, 'He is the only son of my mother's father.' How is he related to Priya?", ["Maternal Uncle", "Brother", "Father", "Cousin"], 0, "Mother's father's only son is the mother's brother."),
    ("A is B's brother. C is A's mother. D is C's father. How is B related to D?", ["Grandchild", "Son", "Uncle", "Nephew"], 0, "D is C's father and C is B's mother."),
    ("Ravi is the son of Meena's brother. How is Meena related to Ravi?", ["Aunt", "Sister", "Mother", "Cousin"], 0, "Father's sister is aunt."),
    ("K is L's sister. M is K's father. N is M's wife. How is N related to L?", ["Mother", "Aunt", "Sister", "Grandmother"], 0, "M is L's father, so M's wife is L's mother."),
    ("P is Q's daughter. R is Q's brother. How is R related to P?", ["Uncle", "Father", "Brother", "Grandfather"], 0, "A parent's brother is an uncle."),
    ("X is Y's mother. Z is X's husband. How is Z related to Y?", ["Father", "Uncle", "Brother", "Grandfather"], 0, "Mother's husband is father."),
]

_WORD_SEQ = [
    ("Order logically: 1.Seed 2.Fruit 3.Plant 4.Flower", ["1, 3, 4, 2", "1, 4, 3, 2", "3, 1, 4, 2", "1, 2, 3, 4"], 0, "Seed → Plant → Flower → Fruit."),
    ("Order logically: 1.Application 2.Joining 3.Interview 4.Notification", ["4, 1, 3, 2", "1, 4, 3, 2", "4, 3, 1, 2", "1, 3, 4, 2"], 0, "Notification → Application → Interview → Joining."),
    ("Order logically: 1.Doctor 2.Fever 3.Medicine 4.Recovery", ["2, 1, 3, 4", "1, 2, 3, 4", "2, 3, 1, 4", "3, 2, 1, 4"], 0, "Fever → Doctor → Medicine → Recovery."),
    ("Order logically: 1.Sentence 2.Letter 3.Word 4.Paragraph", ["2, 3, 1, 4", "3, 2, 1, 4", "2, 1, 3, 4", "4, 1, 3, 2"], 0, "Letter → Word → Sentence → Paragraph."),
    ("Order logically: 1.Morning 2.Night 3.Afternoon 4.Evening", ["1, 3, 4, 2", "1, 4, 3, 2", "3, 1, 4, 2", "1, 2, 3, 4"], 0, "Chronological day order."),
    ("Order logically: 1.Rain 2.Flood 3.Cloud 4.Evaporation", ["4, 3, 1, 2", "3, 4, 1, 2", "4, 1, 3, 2", "1, 3, 4, 2"], 0, "Evaporation → Cloud → Rain → Flood."),
]

_LOGIC_CLOCK = [
    ("Today is Monday. What day is it after 10 days?", ["Thursday", "Wednesday", "Friday", "Tuesday"], 0, "10 mod 7 = 3 days after Monday = Thursday."),
    ("Today is Friday. What day is it after 15 days?", ["Saturday", "Sunday", "Friday", "Monday"], 0, "15 mod 7 = 1 day after Friday = Saturday."),
    ("Angle between clock hands at 3:00 is:", ["90°", "60°", "120°", "45°"], 0, "3 divisions × 30° = 90°."),
    ("Angle between clock hands at 6:00 is:", ["180°", "90°", "120°", "150°"], 0, "Opposite sides of the dial = 180°."),
    ("Angle between clock hands at 2:00 is:", ["60°", "45°", "90°", "30°"], 0, "2 divisions × 30° = 60°."),
    ("5 machines make 5 parts in 5 min. Time for 10 machines to make 10 parts:", ["5 min", "10 min", "2 min", "20 min"], 0, "Each machine takes 5 min for 1 part."),
    ("All cadets are punctual. Ravi is a cadet. Therefore:", ["Ravi is punctual", "All punctual people are cadets", "Ravi is never tired", "None"], 0, "Direct syllogism."),
    ("If all pens are tools and no tool is liquid, which holds?", ["No pen is liquid", "Some pens are liquid", "All tools are pens", "None"], 0, "Pens are a subset of tools, which are disjoint from liquids."),
]


def _pick_static(rng: random.Random, pool: list[tuple], qid: str, category: str) -> dict[str, Any]:
    entry = rng.choice(pool)
    if len(entry) == 3:
        opts_l, c_idx, exp_l = entry
        tagged = [(o, i == c_idx) for i, o in enumerate(opts_l)]
        rng.shuffle(tagged)
        return {
            "id": qid,
            "booklet": 1,
            "category": category,
            "prompt": "Find the odd one out:",
            "options": [t[0] for t in tagged],
            "correct_index": next(i for i, t in enumerate(tagged) if t[1]),
            "explanation": exp_l,
        }
    prompt, opts, correct_idx, exp = entry
    tagged = [(o, i == correct_idx) for i, o in enumerate(opts)]
    rng.shuffle(tagged)
    return {
        "id": qid,
        "booklet": 1,
        "category": category,
        "prompt": prompt,
        "options": [t[0] for t in tagged],
        "correct_index": next(i for i, t in enumerate(tagged) if t[1]),
        "explanation": exp,
    }


def _build_verbal_50(rng: random.Random, prefix: str) -> list[dict[str, Any]]:
    builders = [
        lambda qid: _v_number_series(rng, qid),
        lambda qid: _v_coding(rng, qid),
        lambda qid: _v_alpha_series(rng, qid),
        lambda qid: _v_direction(rng, qid),
        lambda qid: _v_math_ops(rng, qid),
        lambda qid: _v_ranking(rng, qid),
        lambda qid: _v_num_analogy(rng, qid),
        lambda qid: _pick_static(rng, _VERBAL_ANALOGIES, qid, "Verbal Analogy"),
        lambda qid: _pick_static(rng, _ODD_WORDS, qid, "Odd One Out"),
        lambda qid: _pick_static(rng, _BLOOD_REL, qid, "Blood Relations"),
        lambda qid: _pick_static(rng, _WORD_SEQ, qid, "Logical Sequence"),
        lambda qid: _pick_static(rng, _LOGIC_CLOCK, qid, "Logic & Clocks"),
    ]
    questions: list[dict[str, Any]] = []
    for i in range(VERBAL_COUNT):
        fn = builders[i % len(builders)]
        questions.append(fn(f"{prefix}-v{i + 1}"))
    rng.shuffle(questions)
    for i, q in enumerate(questions, start=1):
        q["number"] = i
    return questions


# ---------------- Non-Verbal SVG Spec Generators ----------------
# Every question emits structured visual specs rendered by src/components/NonVerbalSvg.tsx.

def _nv_arrow_rotation(rng: random.Random, qid: str) -> dict[str, Any]:
    start = rng.choice([0, 45, 90, 135, 180, 225, 270])
    step = rng.choice([45, 90, 135])
    seq = [{"kind": "arrow", "angle": (start + i * step) % 360} for i in range(4)]
    ans_angle = (start + 4 * step) % 360
    wrong_angles = [(ans_angle + 45) % 360, (ans_angle + 90) % 360, (ans_angle + 180) % 360]
    tagged = [({"kind": "arrow", "angle": ans_angle}, True)] + [
        ({"kind": "arrow", "angle": a}, False) for a in wrong_angles
    ]
    rng.shuffle(tagged)
    return {
        "id": qid,
        "booklet": 2,
        "category": "Figure Rotation",
        "prompt": "Which figure continues the rotation sequence?",
        "prompt_visuals": seq,
        "option_visuals": [t[0] for t in tagged],
        "options": ["A", "B", "C", "D"],
        "correct_index": next(i for i, t in enumerate(tagged) if t[1]),
        "explanation": f"The arrow rotates clockwise by {step}° in each step. Next angle is {ans_angle}°.",
    }


def _nv_dot_progression(rng: random.Random, qid: str) -> dict[str, Any]:
    start = rng.randint(1, 3)
    step = rng.choice([1, 2])
    shape = rng.choice(["circle", "square"])
    seq = [{"kind": "dots", "count": start + i * step, "shape": shape} for i in range(4)]
    ans_n = start + 4 * step
    wrong = [ans_n + 1, max(1, ans_n - 1), ans_n + 2]
    tagged = [({"kind": "dots", "count": ans_n, "shape": shape}, True)] + [
        ({"kind": "dots", "count": n, "shape": shape}, False) for n in wrong
    ]
    rng.shuffle(tagged)
    return {
        "id": qid,
        "booklet": 2,
        "category": "Dot Progression",
        "prompt": "Choose the figure that completes the dot sequence:",
        "prompt_visuals": seq,
        "option_visuals": [t[0] for t in tagged],
        "options": ["A", "B", "C", "D"],
        "correct_index": next(i for i, t in enumerate(tagged) if t[1]),
        "explanation": f"The dot count increases by +{step} in each frame, giving {ans_n} dots next.",
    }


def _nv_polygon_sides(rng: random.Random, qid: str) -> dict[str, Any]:
    start = rng.choice([3, 4])
    seq = [{"kind": "polygon", "sides": start + i} for i in range(3)]
    ans_s = start + 3
    wrong = [ans_s + 1, ans_s + 2, max(3, ans_s - 2)]
    tagged = [({"kind": "polygon", "sides": ans_s}, True)] + [
        ({"kind": "polygon", "sides": s}, False) for s in wrong
    ]
    rng.shuffle(tagged)
    return {
        "id": qid,
        "booklet": 2,
        "category": "Shape Series",
        "prompt": "Select the next shape based on the number of sides:",
        "prompt_visuals": seq,
        "option_visuals": [t[0] for t in tagged],
        "options": ["A", "B", "C", "D"],
        "correct_index": next(i for i, t in enumerate(tagged) if t[1]),
        "explanation": f"Each polygon gains 1 side ({start}, {start + 1}, {start + 2} → {ans_s} sides).",
    }


def _nv_mirror_image(rng: random.Random, qid: str) -> dict[str, Any]:
    glyph = rng.choice(["F", "L", "P", "R", "E", "G", "K", "B", "J", "N"])
    base = {"kind": "glyph", "char": glyph, "flipX": False, "flipY": False, "rot": 0}
    ans = {"kind": "glyph", "char": glyph, "flipX": True, "flipY": False, "rot": 0}
    wrongs = [
        {"kind": "glyph", "char": glyph, "flipX": False, "flipY": True, "rot": 0},
        {"kind": "glyph", "char": glyph, "flipX": True, "flipY": True, "rot": 0},
        {"kind": "glyph", "char": glyph, "flipX": False, "flipY": False, "rot": 90},
    ]
    tagged = [(ans, True)] + [(w, False) for w in wrongs]
    rng.shuffle(tagged)
    return {
        "id": qid,
        "booklet": 2,
        "category": "Mirror Image",
        "prompt": "Identify the vertical mirror image of the figure shown:",
        "prompt_visuals": [base, {"kind": "mirror_bar"}],
        "option_visuals": [t[0] for t in tagged],
        "options": ["A", "B", "C", "D"],
        "correct_index": next(i for i, t in enumerate(tagged) if t[1]),
        "explanation": "A vertical mirror flips left and right horizontally while keeping top and bottom unchanged.",
    }


def _nv_odd_shape(rng: random.Random, qid: str) -> dict[str, Any]:
    mode = rng.choice(["fill", "sides", "direction", "corner"])
    if mode == "fill":
        s = rng.choice([3, 4, 5, 6])
        items = [({"kind": "polygon", "sides": s, "filled": True}, False) for _ in range(3)] + [
            ({"kind": "polygon", "sides": s, "filled": False}, True)
        ]
        exp = "Three figures are shaded solid; the odd one out is hollow."
    elif mode == "sides":
        common, odd = rng.choice([(4, 3), (6, 5), (5, 4), (3, 4)])
        items = [({"kind": "polygon", "sides": common, "filled": False}, False) for _ in range(3)] + [
            ({"kind": "polygon", "sides": odd, "filled": False}, True)
        ]
        exp = f"Three figures are {common}-sided polygons; the odd one out has {odd} sides."
    elif mode == "direction":
        common_a = rng.choice([0, 90, 180, 270])
        odd_a = (common_a + 180) % 360
        items = [({"kind": "arrow", "angle": common_a}, False) for _ in range(3)] + [
            ({"kind": "arrow", "angle": odd_a}, True)
        ]
        exp = f"Three arrows point toward {common_a}°; the odd one points opposite ({odd_a}°)."
    else:
        common_c = rng.choice([0, 1, 2, 3])
        odd_c = (common_c + 2) % 4
        items = [({"kind": "corner_dot", "corner": common_c}, False) for _ in range(3)] + [
            ({"kind": "corner_dot", "corner": odd_c}, True)
        ]
        exp = "Three squares have the dot in the same corner; one differs."
    rng.shuffle(items)
    return {
        "id": qid,
        "booklet": 2,
        "category": "Odd Figure Out",
        "prompt": "Find the odd figure out:",
        "prompt_visuals": [],
        "option_visuals": [t[0] for t in items],
        "options": ["A", "B", "C", "D"],
        "correct_index": next(i for i, t in enumerate(items) if t[1]),
        "explanation": exp,
    }


def _nv_corner_move(rng: random.Random, qid: str) -> dict[str, Any]:
    start = rng.randint(0, 3)
    seq = [{"kind": "corner_dot", "corner": (start + i) % 4} for i in range(3)]
    ans_c = (start + 3) % 4
    wrongs = [(ans_c + 1) % 4, (ans_c + 2) % 4, (ans_c + 3) % 4]
    tagged = [({"kind": "corner_dot", "corner": ans_c}, True)] + [
        ({"kind": "corner_dot", "corner": c}, False) for c in wrongs
    ]
    rng.shuffle(tagged)
    return {
        "id": qid,
        "booklet": 2,
        "category": "Position Shift",
        "prompt": "The marker moves clockwise around the corners. Which figure comes next?",
        "prompt_visuals": seq,
        "option_visuals": [t[0] for t in tagged],
        "options": ["A", "B", "C", "D"],
        "correct_index": next(i for i, t in enumerate(tagged) if t[1]),
        "explanation": "The dot advances one corner clockwise each step.",
    }


def _nv_shade_toggle(rng: random.Random, qid: str) -> dict[str, Any]:
    start_fill = rng.choice([True, False])
    sides = rng.choice([3, 4, 5, 6])
    seq = [
        {"kind": "polygon", "sides": sides, "filled": (i % 2 == 0) == start_fill, "rot": i * 30}
        for i in range(4)
    ]
    ans_fill = (4 % 2 == 0) == start_fill
    ans = {"kind": "polygon", "sides": sides, "filled": ans_fill, "rot": 120}
    wrongs = [
        {"kind": "polygon", "sides": sides, "filled": not ans_fill, "rot": 120},
        {"kind": "polygon", "sides": sides + 1, "filled": ans_fill, "rot": 120},
        {"kind": "polygon", "sides": max(3, sides - 1), "filled": not ans_fill, "rot": 120},
    ]
    tagged = [(ans, True)] + [(w, False) for w in wrongs]
    rng.shuffle(tagged)
    return {
        "id": qid,
        "booklet": 2,
        "category": "Shading & Rotation",
        "prompt": "Which figure continues the alternating shading pattern?",
        "prompt_visuals": seq,
        "option_visuals": [t[0] for t in tagged],
        "options": ["A", "B", "C", "D"],
        "correct_index": next(i for i, t in enumerate(tagged) if t[1]),
        "explanation": "The shading alternates every frame while keeping the same polygon.",
    }


def _build_non_verbal_50(rng: random.Random, prefix: str) -> list[dict[str, Any]]:
    builders = [
        _nv_arrow_rotation,
        _nv_dot_progression,
        _nv_polygon_sides,
        _nv_mirror_image,
        _nv_odd_shape,
        _nv_corner_move,
        _nv_shade_toggle,
    ]
    questions: list[dict[str, Any]] = []
    for i in range(NON_VERBAL_COUNT):
        questions.append(builders[i % len(builders)](rng, f"{prefix}-nv{i + 1}"))
    rng.shuffle(questions)
    for i, q in enumerate(questions, start=1):
        q["number"] = i
    return questions


def _build_full_oir_set(set_number: int) -> dict[str, Any]:
    rng = random.Random(202600 + set_number * 97)
    prefix = f"oir-{set_number}"
    verbal = _build_verbal_50(rng, prefix)
    non_verbal = _build_non_verbal_50(rng, prefix)
    return {
        "set_number": set_number,
        "title": f"OIR Mixed Test {set_number:02d}",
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
        return "OIR 4", "Developing. Practise series, coding, and rotation shortcuts."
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
