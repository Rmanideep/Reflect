export type FaqItem = {
  question: string;
  answer: string;
};

export type GuideFact = {
  label: string;
  value: string;
};

export type GuideSection = {
  heading: string;
  paragraphs: string[];
};

export type GuidePageContent = {
  slug: string;
  title: string;
  description: string;
  h1: string;
  lede: string;
  practiceHref: string;
  practiceLabel: string;
  facts: GuideFact[];
  sections: GuideSection[];
  related: { href: string; label: string }[];
  faqs: FaqItem[];
};

export const HOME_FAQS: FaqItem[] = [
  {
    question: "What is an SSB psychology test?",
    answer:
      "At the Services Selection Board, Stage II psychology usually means four written tests: TAT, WAT, SRT, and SDT. A psychologist reads them together with your Personal Information Questionnaire, not as four separate quizzes.",
  },
  {
    question: "Can I practise TAT, WAT, SRT, and SDT online for free?",
    answer:
      "Yes. Reflect lets you practise all four psych tests, plus OIR, PPDT, interview, and lecturette, for free. Your first full psychological evaluation is also free.",
  },
  {
    question: "Are TAT, WAT, SRT, and SDT judged separately?",
    answer:
      "Each test has its own format, but the reading is cross-checked. A TAT story, a WAT sentence, an SRT action, and your SDT self-view should describe the same person. Reflect is built around that combined reading.",
  },
  {
    question: "Does Reflect give model SSB stories to memorise?",
    answer:
      "No. Memorised stories are easy to spot and they hide how you actually think. Reflect quotes lines you wrote and shows the pattern across tests, so you can review honestly before the hall.",
  },
  {
    question: "Is Reflect an official SSB or DIPR assessment?",
    answer:
      "No. Reflect is independent practice and self-review software for candidates. Only the board assesses you. The reports are a practice aid, not an official SSB result.",
  },
];

export const FAQ_GROUPS: { heading: string; items: FaqItem[] }[] = [
  {
    heading: "SSB psychology",
    items: [
      ...HOME_FAQS,
      {
        question: "What does a psychologist look for in TAT, WAT, SRT, and SDT?",
        answer:
          "The usual focus is Officer Like Qualities: how you frame a situation, take practical action, work with others, and describe yourself honestly. Consistency across the four tests matters more than a clever line in one story.",
      },
      {
        question: "Should I write TAT stories in a fixed hero template?",
        answer:
          "A clear beginning, action, and result helps. A rigid script does not. The useful habit is noticing whether your hero actually does something practical, and whether that same habit shows up in SRT and SDT.",
      },
    ],
  },
  {
    heading: "Practice on Reflect",
    items: [
      {
        question: "Which tests can I practise on Reflect?",
        answer:
          "TAT, WAT, SRT, SDT, OIR, PPDT, interview lessons, and lecturette. Screening, psychology, interview, and lecturette sit in the same workspace.",
      },
      {
        question: "Can I type, or do I have to upload handwritten sheets?",
        answer:
          "Both. You can type in the workspace, or photograph handwritten sheets for a full evaluation. Hall timing, bells, and page-turns are available when you want the closer simulation.",
      },
      {
        question: "What is included in the free plan?",
        answer:
          "Practice for the psych tests, OIR, PPDT, interview, and lecturette is free. The first full evaluation is free. Pro adds line-by-line feedback, OLQ dashboards, and extra evaluations.",
      },
      {
        question: "How is a full evaluation different from daily practice?",
        answer:
          "Daily practice is one test at a time. A full evaluation runs the psych battery together, can use your PIQ, and returns a colour-coded PDF with the cross-test pattern.",
      },
    ],
  },
  {
    heading: "Interview, lecturette, and screening",
    items: [
      {
        question: "Can I practise the SSB interview from my PIQ?",
        answer:
          "Yes. Interview practice includes guided lessons and questions built from your PIQ, so you rehearse your own life rather than a borrowed script.",
      },
      {
        question: "How does lecturette practice work?",
        answer:
          "You pick a card, prepare, and speak. Reflect can review pace, fillers, and whether the structure holds, then give you a transcript of the talk you actually gave.",
      },
      {
        question: "Does Reflect include OIR and PPDT?",
        answer:
          "Yes. OIR covers timed verbal and non-verbal reasoning. PPDT uses a hazy picture, a short written story, and the same screening habit you need on Day 1.",
      },
    ],
  },
];

const PSYCH_RELATED = [
  { href: "/tat-practice", label: "TAT practice" },
  { href: "/wat-practice", label: "WAT practice" },
  { href: "/srt-practice", label: "SRT practice" },
  { href: "/sdt-practice", label: "SDT practice" },
  { href: "/ssb-psychology-practice", label: "Full psych battery" },
];

export const GUIDE_PAGES: GuidePageContent[] = [
  {
    slug: "ssb-psychology-practice",
    title: "SSB Psychology Test Practice — TAT, WAT, SRT, SDT",
    description:
      "Practise the SSB psychology battery online. TAT, WAT, SRT, and SDT with hall timing, PIQ cross-check, and a combined reading of your own answers.",
    h1: "SSB psychology practice for TAT, WAT, SRT, and SDT.",
    lede: "The board does not read one story in isolation. Practise the four psych tests in one workspace, then sit a full evaluation that checks them against each other and your PIQ.",
    practiceHref: "/practice",
    practiceLabel: "Open psych practice",
    facts: [
      { label: "Tests", value: "TAT, WAT, SRT, SDT" },
      { label: "Practice", value: "Free, timed or untimed" },
      { label: "Full battery", value: "First evaluation free" },
      { label: "Reading", value: "Cross-test, with optional PIQ" },
    ],
    sections: [
      {
        heading: "Why the four tests are read together",
        paragraphs: [
          "TAT shows how you build a story from a picture. WAT shows the first sentence that comes to mind. SRT shows what you do in a tight situation. SDT shows how you describe yourself. A psychologist looks for the same person in all four.",
          "If the TAT hero takes charge, the SRT waits for someone else, and the SDT claims you are decisive, that gap is the useful finding. Reflect is built to surface that pattern from lines you actually wrote.",
        ],
      },
      {
        heading: "How to practise without collecting model answers",
        paragraphs: [
          "Sit each test under the same time pressure you will meet in the hall. Write in your own words. Then read the attempt back: where did you take a practical step, where did you wait, and where did the sentence stay vague?",
          "Reflect keeps every attempt, so last week’s WAT set can sit beside this week’s SRT. The point is a clearer self-review, not a script to fake on the day.",
        ],
      },
      {
        heading: "What a full evaluation adds",
        paragraphs: [
          "A full evaluation runs the battery together. You can type, or upload handwritten sheets. PIQ is optional, and it makes the reading tighter because interview answers and psych answers are supposed to belong to one candidate.",
          "The report quotes your lines, flags thin or passive sentences, and shows an OLQ profile. It is practice feedback, not an official SSB result.",
        ],
      },
    ],
    related: [
      ...PSYCH_RELATED.filter((item) => item.href !== "/ssb-psychology-practice"),
      { href: "/ppdt-practice", label: "PPDT practice" },
      { href: "/faq", label: "SSB FAQ" },
    ],
    faqs: [
      {
        question: "What is the SSB psychology test battery?",
        answer:
          "After screening, Stage II psychology usually includes TAT, WAT, SRT, and SDT, written in one sitting and read by a psychologist with your PIQ.",
      },
      {
        question: "Can I practise the full SSB psych battery online?",
        answer:
          "Yes. Reflect has free practice for each test and a full evaluation that reads TAT, WAT, SRT, and SDT together.",
      },
      {
        question: "Do I need to finish all four tests before I practise?",
        answer:
          "No. You can open one test at a time. Sit the full battery when you want the combined reading.",
      },
    ],
  },
  {
    slug: "tat-practice",
    title: "TAT Practice for SSB — Thematic Apperception Test",
    description:
      "Practise the SSB TAT online with timed picture stories, gender-matched sets, and feedback that checks your stories against WAT, SRT, and SDT.",
    h1: "TAT practice for the SSB psychology test.",
    lede: "The Thematic Apperception Test asks for a story from a picture, usually after a short viewing window. Practise hall timing, then see whether the hero’s action matches the rest of your booklet.",
    practiceHref: "/practice/tat",
    practiceLabel: "Start TAT practice",
    facts: [
      { label: "Usual hall format", value: "11 pictures + 1 blank slide" },
      { label: "Typical timing", value: "About 30 seconds view, 4 minutes write" },
      { label: "On Reflect", value: "Timed or untimed, male and female sets" },
      { label: "Checked against", value: "SRT action and SDT self-view" },
    ],
    sections: [
      {
        heading: "What TAT is asking you to do",
        paragraphs: [
          "You look at a picture, then write a story with a situation, a person who acts, and a result. The picture is a prompt, not a puzzle with one official plot.",
          "Useful stories stay close to what is actually in the frame, give the main person a practical next step, and end with a result rather than a hope that someone else will notice.",
        ],
      },
      {
        heading: "How to practise TAT on Reflect",
        paragraphs: [
          "Open a set, view the picture, and write. Use timed mode when you want the hall clock. Gender-matched picture sets follow the profile you save.",
          "After a set, read the stories as a group. Recurring themes matter more than one strong slide. If every hero waits, or every problem is solved by luck, that pattern will also show up in SRT.",
        ],
      },
      {
        heading: "What not to do with TAT",
        paragraphs: [
          "Do not memorise sample stories. A borrowed plot rarely survives a blank slide, and it will not match the sentences you write in WAT.",
          "Do not treat TAT as a moral essay. The psychologist can only read what the hero does, who else is involved, and how the situation actually closes.",
        ],
      },
    ],
    related: PSYCH_RELATED.filter((item) => item.href !== "/tat-practice"),
    faqs: [
      {
        question: "How many pictures are there in the SSB TAT?",
        answer:
          "The usual format is 11 pictures and a 12th blank slide. You view each picture briefly, then write the story in a few minutes.",
      },
      {
        question: "Can I practise TAT online with a timer?",
        answer:
          "Yes. Reflect TAT practice can run timed or untimed, with picture sets matched to your profile.",
      },
      {
        question: "Is TAT marked on its own?",
        answer:
          "TAT is one part of the psych battery. The reading is stronger when the same initiative shows up in SRT and in how you describe yourself in SDT.",
      },
    ],
  },
  {
    slug: "wat-practice",
    title: "WAT Practice for SSB — Word Association Test",
    description:
      "Practise the SSB Word Association Test online. Timed WAT words, 15-second sentences, and review of clarity, agency, and consistency with TAT and SRT.",
    h1: "WAT practice for the SSB Word Association Test.",
    lede: "WAT flashes a word and asks for the first complete sentence that comes to mind. The useful habit is a clear, owned sentence under time pressure, not a polished slogan.",
    practiceHref: "/practice/wat",
    practiceLabel: "Start WAT practice",
    facts: [
      { label: "Usual hall format", value: "About 60 words" },
      { label: "Typical timing", value: "About 15 seconds per word" },
      { label: "On Reflect", value: "Timed sets from a large word bank" },
      { label: "Checked against", value: "TAT agency and SRT tone" },
    ],
    sections: [
      {
        heading: "What WAT is looking at",
        paragraphs: [
          "The clock is short on purpose. The sentence shows how you naturally frame a word: whether you take a practical stance, stay vague, or freeze on a hard cue such as failure or fear.",
          "A complete sentence with a verb is easier to read than a fragment. “Delay is bad” says less than a line that names what you do when delay appears.",
        ],
      },
      {
        heading: "How to practise WAT on Reflect",
        paragraphs: [
          "Run a timed set and write the first honest sentence, not the sentence you think a book wants. Then review the set for repeated habits: missing verbs, borrowed lines, or a sudden change of tone on difficult words.",
          "Compare a WAT set with a TAT or SRT attempt from the same week. The same person should be visible in both.",
        ],
      },
      {
        heading: "Hard words are still ordinary sentences",
        paragraphs: [
          "Words about fear, failure, or anger do not need a speech. They need a response that stays practical and owned. Over-correcting every negative word into a slogan is as readable as avoiding the word altogether.",
        ],
      },
    ],
    related: PSYCH_RELATED.filter((item) => item.href !== "/wat-practice"),
    faqs: [
      {
        question: "How many words are there in the SSB WAT?",
        answer:
          "The usual hall format is about 60 words, each shown for a short window of around 15 seconds. Follow the instructions given on your board day.",
      },
      {
        question: "Should WAT answers always be positive?",
        answer:
          "The useful quality is a clear, realistic response. Forced positivity with no action is weaker than a plain sentence that names what you do next.",
      },
      {
        question: "Can I practise WAT online for free?",
        answer:
          "Yes. WAT practice on Reflect is free. Line-by-line feedback is part of Pro.",
      },
    ],
  },
  {
    slug: "srt-practice",
    title: "SRT Practice for SSB — Situation Reaction Test",
    description:
      "Practise the SSB Situation Reaction Test online. Timed SRT situations, practical responses, and a check against TAT stories and SDT self-view.",
    h1: "SRT practice for the SSB Situation Reaction Test.",
    lede: "SRT gives you everyday situations and very little time. The reading is about the next practical step you take, who you involve, and whether that action matches the rest of your booklet.",
    practiceHref: "/practice/srt",
    practiceLabel: "Start SRT practice",
    facts: [
      { label: "Usual hall format", value: "About 60 situations" },
      { label: "Typical timing", value: "About 30 minutes for the booklet" },
      { label: "On Reflect", value: "Timed or untimed sets, gender-aware wording" },
      { label: "Checked against", value: "TAT action and SDT claims" },
    ],
    sections: [
      {
        heading: "What a useful SRT response looks like",
        paragraphs: [
          "Name the problem, take a feasible step, and close the situation. Involve other people when the situation is not yours alone. Keep the response short enough to finish the booklet.",
          "Waiting for someone to decide, or writing that you would “try” without a next step, leaves the psychologist with very little to read.",
        ],
      },
      {
        heading: "How to practise SRT on Reflect",
        paragraphs: [
          "Use timed mode when you want the 30-minute pressure. Write the way you would in the hall: one or two clear lines, not a paragraph of options.",
          "After the set, look for repeated habits. Do you take charge only when the situation is easy? Do you dump the problem on a friend? Those habits also appear in TAT.",
        ],
      },
      {
        heading: "SRT is not a catalogue of heroic rescues",
        paragraphs: [
          "A practical response can be ordinary: arrange transport, inform the right person, start the work in front of you. Unrealistic shortcuts are easier to spot than a plain, finished action.",
        ],
      },
    ],
    related: PSYCH_RELATED.filter((item) => item.href !== "/srt-practice"),
    faqs: [
      {
        question: "How many situations are there in the SSB SRT?",
        answer:
          "The usual format is about 60 situations in about 30 minutes. Exact instructions on the day take priority.",
      },
      {
        question: "How long should an SRT answer be?",
        answer:
          "Short and complete. One or two lines that name the action are usually enough. The clock does not leave room for essays.",
      },
      {
        question: "Can I practise SRT online with a timer?",
        answer:
          "Yes. Reflect SRT practice can run timed or untimed, with a large bank of situations.",
      },
    ],
  },
  {
    slug: "sdt-practice",
    title: "SDT Practice for SSB — Self Description Test",
    description:
      "Practise the SSB Self Description Test online. Write the five SDT perspectives, then compare your self-view with TAT, WAT, and SRT answers.",
    h1: "SDT practice for the SSB Self Description Test.",
    lede: "SDT asks how parents, teachers, friends, you, and your future self would describe you. The useful work is an honest self-view that can survive a cross-check with the rest of the booklet.",
    practiceHref: "/practice/sdt",
    practiceLabel: "Start SDT practice",
    facts: [
      { label: "Usual format", value: "Five perspectives" },
      { label: "Typical timing", value: "About 15 minutes" },
      { label: "On Reflect", value: "Timed or untimed SDT practice" },
      { label: "Checked against", value: "TAT, WAT, SRT, and PIQ" },
    ],
    sections: [
      {
        heading: "The five views, written as other people would speak",
        paragraphs: [
          "Parents or guardians, teachers, friends, your own view, and the person you want to become. Each paragraph should sound like that viewpoint, not five copies of the same compliment.",
          "A weakness you are actually working on is more readable than a perfect self-portrait. The interview and the psych booklet will test the same claims.",
        ],
      },
      {
        heading: "Why SDT is cross-checked",
        paragraphs: [
          "If SDT says you take charge, SRT should show a next step. If SDT says friends rely on you in a group, TAT stories should not leave every problem to someone else.",
          "Reflect can place that self-view beside the rest of the battery, including PIQ when you add it, so the gap is visible before the hall.",
        ],
      },
      {
        heading: "How to practise SDT on Reflect",
        paragraphs: [
          "Write under the timer at least once. Then read the five paragraphs aloud. If they could belong to anyone, they are too generic. If they contradict your SRT, that is the review to do next.",
        ],
      },
    ],
    related: PSYCH_RELATED.filter((item) => item.href !== "/sdt-practice"),
    faqs: [
      {
        question: "What do you write in the SSB Self Description Test?",
        answer:
          "The usual prompts ask what parents, teachers, and friends think of you, what you think of yourself, and what kind of person you want to be.",
      },
      {
        question: "Should SDT hide weaknesses?",
        answer:
          "No. A real, workable weakness is safer than a perfect claim the rest of the booklet does not support.",
      },
      {
        question: "Can I practise SDT online?",
        answer:
          "Yes. SDT practice on Reflect is free, timed or untimed, and can be reviewed with the other psych tests.",
      },
    ],
  },
  {
    slug: "ppdt-practice",
    title: "PPDT Practice for SSB — Picture Perception and Discussion Test",
    description:
      "Practise SSB PPDT online. Observe a hazy picture, write a short story, and prepare for screening with the same timing habit as Day 1.",
    h1: "PPDT practice for SSB screening.",
    lede: "Picture Perception and Discussion Test is part of Day 1 screening. You observe a hazy picture, write a short story, and later narrate it. Practise the writing habit before you sit the board.",
    practiceHref: "/screening/ppdt",
    practiceLabel: "Start PPDT practice",
    facts: [
      { label: "Stage", value: "Day 1 screening, with OIR" },
      { label: "Prompt", value: "One hazy picture" },
      { label: "On Reflect", value: "Timed PPDT practice in Screening" },
      { label: "Next after screening", value: "TAT uses a similar story habit" },
    ],
    sections: [
      {
        heading: "What PPDT asks on screening day",
        paragraphs: [
          "You get a brief look at a hazy picture, then a short window to write the number of characters, their details, and a story. Later you narrate that story in the group.",
          "The written story still needs a situation, a person who acts, and a result. Screening is looking for a candidate who can perceive, write, and speak under time pressure.",
        ],
      },
      {
        heading: "How to practise PPDT on Reflect",
        paragraphs: [
          "Open PPDT from Screening, observe the picture, and write. Treat the clock as part of the practice. After you write, read whether the story actually uses the picture or floats away from it.",
          "PPDT is not TAT, but the writing habit carries forward. A candidate who waits in every PPDT story often waits in TAT as well.",
        ],
      },
      {
        heading: "PPDT sits beside OIR, not instead of it",
        paragraphs: [
          "Screening usually pairs OIR reasoning with PPDT. Practise both. A strong story does not replace the verbal and non-verbal paper, and a strong OIR does not replace a clear narration.",
        ],
      },
    ],
    related: [
      { href: "/oir-practice", label: "OIR practice" },
      { href: "/tat-practice", label: "TAT practice" },
      { href: "/ssb-psychology-practice", label: "Full psych battery" },
      { href: "/faq", label: "SSB FAQ" },
    ],
    faqs: [
      {
        question: "What is PPDT in SSB?",
        answer:
          "PPDT is Picture Perception and Discussion Test, usually part of Day 1 screening. You observe a hazy picture, write a story, and later narrate it.",
      },
      {
        question: "Is PPDT the same as TAT?",
        answer:
          "No. PPDT is a screening test with one hazy picture and a group discussion. TAT is a Stage II psychology test with a series of pictures and a blank slide.",
      },
      {
        question: "Can I practise PPDT online?",
        answer:
          "Yes. Reflect includes PPDT practice in the Screening workspace.",
      },
    ],
  },
  {
    slug: "oir-practice",
    title: "OIR Practice for SSB — Officer Intelligence Rating Test",
    description:
      "Practise SSB OIR online. Timed verbal and non-verbal reasoning for Day 1 screening, in the same workspace as PPDT and the psych tests.",
    h1: "OIR practice for SSB screening.",
    lede: "Officer Intelligence Rating is the reasoning paper on screening day. Practise verbal and non-verbal sets under time pressure, then move to PPDT in the same workspace.",
    practiceHref: "/screening/oir",
    practiceLabel: "Start OIR practice",
    facts: [
      { label: "Stage", value: "Day 1 screening, with PPDT" },
      { label: "Paper", value: "Verbal and non-verbal reasoning" },
      { label: "On Reflect", value: "Timed OIR sets" },
      { label: "After screening", value: "Psychology, GTO, and interview" },
    ],
    sections: [
      {
        heading: "What OIR is for",
        paragraphs: [
          "OIR is a screening filter, not a psychology test. It checks how quickly and accurately you handle verbal and non-verbal reasoning items.",
          "The useful practice is timed work with review of the items you missed, not collecting shortcuts that fail when the pattern changes.",
        ],
      },
      {
        heading: "How to practise OIR on Reflect",
        paragraphs: [
          "Open OIR from Screening and sit a timed set. Verbal and non-verbal items are both there. After the set, look at the misses: was it the clock, a misread question, or a pattern you have not practised?",
          "Keep OIR practice regular in the weeks before a board. Screening day is a poor time to see the item types for the first time.",
        ],
      },
      {
        heading: "OIR does not replace PPDT",
        paragraphs: [
          "Candidates are screened on the combination. Practise the reasoning paper and the picture story. Both belong to Day 1.",
        ],
      },
    ],
    related: [
      { href: "/ppdt-practice", label: "PPDT practice" },
      { href: "/ssb-psychology-practice", label: "Full psych battery" },
      { href: "/ssb-interview-practice", label: "Interview practice" },
      { href: "/faq", label: "SSB FAQ" },
    ],
    faqs: [
      {
        question: "What is OIR in SSB?",
        answer:
          "OIR is Officer Intelligence Rating, a verbal and non-verbal reasoning test used in SSB screening, usually with PPDT.",
      },
      {
        question: "Is OIR part of the psychology tests?",
        answer:
          "No. OIR is screening. TAT, WAT, SRT, and SDT come later, if you are screened in.",
      },
      {
        question: "Can I practise OIR online for free?",
        answer:
          "Yes. OIR practice on Reflect is free and timed.",
      },
    ],
  },
  {
    slug: "ssb-interview-practice",
    title: "SSB Interview Practice — PIQ-Based Personal Interview",
    description:
      "Practise the SSB personal interview online. Guided lessons and questions built from your PIQ, with feedback on wording rather than a borrowed script.",
    h1: "SSB interview practice from your own PIQ.",
    lede: "The Interviewing Officer asks about your life, not a model answer. Practise personal, academic, current affairs, and defence questions, including prompts built from the PIQ you actually filled.",
    practiceHref: "/interview",
    practiceLabel: "Open interview practice",
    facts: [
      { label: "Focus", value: "Personal interview, not a speech" },
      { label: "On Reflect", value: "Lessons plus PIQ-based questions" },
      { label: "Answer modes", value: "Speak, type, or upload notes" },
      { label: "Checked against", value: "PIQ, SDT, and the psych booklet" },
    ],
    sections: [
      {
        heading: "What the interview is reading",
        paragraphs: [
          "The officer already has your PIQ. Questions often start from a gap year, a subject, a responsibility, or a choice you wrote down. A borrowed success story collapses as soon as the follow-up asks for a week, a name, or a result.",
          "Clear answers own what happened, name what you did, and stop. Apology, vagueness, and a speech about leadership are harder to believe than a plain account.",
        ],
      },
      {
        heading: "How interview practice works on Reflect",
        paragraphs: [
          "Work through guided lessons on personal life, academics, current affairs, and defence. Save answers. When your PIQ is on file, practise the questions that come from it.",
          "Pro feedback comments on wording. It does not hand you a script. The point is to hear where the answer went vague, then tell the same event more clearly.",
        ],
      },
      {
        heading: "Interview and psychology should describe one person",
        paragraphs: [
          "If SDT says you take responsibility, the interview should be able to give an example. If the psych booklet is practical and the interview is all slogans, that gap is visible. Practise both in the same workspace so you can compare them.",
        ],
      },
    ],
    related: [
      { href: "/lecturette-practice", label: "Lecturette practice" },
      { href: "/sdt-practice", label: "SDT practice" },
      { href: "/ssb-psychology-practice", label: "Full psych battery" },
      { href: "/faq", label: "SSB FAQ" },
    ],
    faqs: [
      {
        question: "How should I prepare for the SSB personal interview?",
        answer:
          "Know your PIQ, practise speaking about your own life, and keep answers specific. Follow-up questions usually ask for the detail behind a claim.",
      },
      {
        question: "Can Reflect generate interview questions from my PIQ?",
        answer:
          "Yes. Once your PIQ is saved, interview practice can ask questions built from it.",
      },
      {
        question: "Does Reflect give model interview answers?",
        answer:
          "No. Feedback is about how you worded your own answer. A script will not survive the officer’s next question.",
      },
    ],
  },
  {
    slug: "lecturette-practice",
    title: "SSB Lecturette Practice — Topics, Timing, and Delivery",
    description:
      "Practise SSB lecturette online. Pick a card, prepare, speak, and review pace, fillers, and structure from the talk you actually gave.",
    h1: "SSB lecturette practice with the talk you actually gave.",
    lede: "Lecturette is a short prepared talk, usually from a card of topics. Practise the three-minute prepare and three-minute speak habit, then review pace, fillers, and whether the structure held.",
    practiceHref: "/lecturette",
    practiceLabel: "Open lecturette practice",
    facts: [
      { label: "Usual habit", value: "Prepare, then speak" },
      { label: "On Reflect", value: "Easy, social, and defence cards" },
      { label: "Review", value: "Pace, fillers, structure, transcript" },
      { label: "Stage", value: "GTO tasks, after screening" },
    ],
    sections: [
      {
        heading: "What lecturette is asking",
        paragraphs: [
          "You draw a card, choose a topic, prepare briefly, and speak. The group and the GTO hear whether you can organise a point, stay with it, and finish.",
          "A lecturette is not a current-affairs dump. A clear opening, two or three developed points, and a last line are easier to follow than a list of headlines.",
        ],
      },
      {
        heading: "How lecturette practice works on Reflect",
        paragraphs: [
          "Pick a card from Easy, Social, or Defence themes, prepare, and talk into the microphone. Reflect can review the delivery: pauses, pace, fillers, and whether the structure holds. You also get a transcript of what you said.",
          "Practise finishing the point. Many talks start clean and then trail off into “um”, “like”, and a missing close.",
        ],
      },
      {
        heading: "Lecturette sits with the rest of GTO",
        paragraphs: [
          "Group discussion and GPE are separate tasks. Lecturette is the one Reflect currently runs as a full practice loop. Use it to build the speaking habit, then take that same clarity into interview answers.",
        ],
      },
    ],
    related: [
      { href: "/ssb-interview-practice", label: "Interview practice" },
      { href: "/ssb-psychology-practice", label: "Full psych battery" },
      { href: "/oir-practice", label: "OIR practice" },
      { href: "/faq", label: "SSB FAQ" },
    ],
    faqs: [
      {
        question: "How long is an SSB lecturette?",
        answer:
          "The usual practice habit is a few minutes to prepare and about three minutes to speak. Follow the timings given on your board day.",
      },
      {
        question: "How do I choose a lecturette topic?",
        answer:
          "Pick the topic you can organise quickly, not the one that sounds most impressive. A clear talk on a familiar topic beats a scattered talk on a grand one.",
      },
      {
        question: "Can I practise lecturette online?",
        answer:
          "Yes. Reflect lecturette practice lets you draw a card, prepare, speak, and review the delivery.",
      },
    ],
  },
];

export const GUIDE_SLUGS = GUIDE_PAGES.map((page) => page.slug);

export function getGuidePage(slug: string): GuidePageContent | undefined {
  return GUIDE_PAGES.find((page) => page.slug === slug);
}

export const PUBLIC_SITEMAP_PATHS = [
  "/",
  "/app",
  "/faq",
  ...GUIDE_SLUGS.map((slug) => `/${slug}`),
];
