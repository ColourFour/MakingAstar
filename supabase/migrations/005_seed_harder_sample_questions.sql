-- Seed 2 additional verified multi-part CAIE 9709 questions for Step 5 adaptive progression testing
-- Source: /Users/sbrooker/repos/exam-bank-pipeline/output/json/question_bank.json
-- Provenance: 11winter25_q09 (9709/11/O/N/25 Q9, P1, 4 stars) and 31summer22_q05 (9709/31/M/J/22 Q5, P3, 3 stars)

insert into public.question_stems (
  id, paper, source_ref, exam_year, session_code, paper_variant, question_number,
  prompt_text, question_image_url, diagram_url, total_marks, active
)
values
  (
    '11winter25_q09',
    'P1',
    '9709/11/O/N/25 Q9',
    2025,
    'w',
    '11',
    '9',
    'An arithmetic progression has first term $2$ and common difference $d$. The sum of the first $n$ terms is denoted by $S_n$.' || E'\n\n' ||
    '(a) It is given that $(S_2 - 1)$, $S_4$, $S_9$ are the first three terms of a second arithmetic progression. Find the value of $d$. [4]' || E'\n' ||
    '(b) Hence find the difference between the values of the 15th terms of the two arithmetic progressions. [4]',
    null,
    null,
    8,
    true
  ),
  (
    '31summer22_q05',
    'P3',
    '9709/31/M/J/22 Q5',
    2022,
    's',
    '31',
    '5',
    'The polynomial $ax^3 - 10x^2 + bx + 8$, where $a$ and $b$ are constants, is denoted by $p(x)$. It is given that $(x - 2)$ is a factor of both $p(x)$ and $p''(x)$.' || E'\n\n' ||
    '(a) Find the values of $a$ and $b$. [5]' || E'\n' ||
    '(b) When $a$ and $b$ have these values, factorise $p(x)$ completely. [3]',
    null,
    null,
    8,
    true
  )
on conflict (id) do update set
  source_ref = excluded.source_ref,
  prompt_text = excluded.prompt_text,
  total_marks = excluded.total_marks,
  active = excluded.active;

insert into public.question_parts (
  id, stem_id, part_label, part_order, topic_id, prompt_text, difficulty, marks, depends_on_part_id
)
values
  ('11winter25_q09_a', '11winter25_q09', '(a)', 1, 'p1_series', 'It is given that $(S_2 - 1)$, $S_4$, $S_9$ are the first three terms of a second arithmetic progression. Find the value of $d$.', 4, 4, null),
  ('11winter25_q09_b', '11winter25_q09', '(b)', 2, 'p1_series', 'Hence find the difference between the values of the 15th terms of the two arithmetic progressions.', 4, 4, '11winter25_q09_a'),
  ('31summer22_q05_a', '31summer22_q05', '(a)', 1, 'p3_algebra', 'Find the values of $a$ and $b$.', 3, 5, null),
  ('31summer22_q05_b', '31summer22_q05', '(b)', 2, 'p3_algebra', 'When $a$ and $b$ have these values, factorise $p(x)$ completely.', 3, 3, '31summer22_q05_a')
on conflict (id) do update set
  prompt_text = excluded.prompt_text,
  difficulty = excluded.difficulty,
  marks = excluded.marks,
  depends_on_part_id = excluded.depends_on_part_id;

insert into public.question_part_secrets (
  part_id, mark_scheme, final_answer, worked_solution, forbidden_tokens
)
values
  (
    '11winter25_q09_a',
    '[
      {"code":"M1","criterion":"Attempt to express S_2 - 1, S_4, and S_9 in terms of d using the AP sum formula."},
      {"code":"A1","criterion":"Obtain simplified expressions S_2 - 1 = 3 + d, S_4 = 8 + 6d, S_9 = 18 + 36d."},
      {"code":"DM1","criterion":"Form a linear equation in d using the equal-differences condition of the second AP."},
      {"code":"A1","criterion":"Solve to obtain d = -1/5 (or -0.2)."}
    ]'::jsonb,
    'd = -1/5',
    'Using $S_n = \frac{n}{2}(2a + (n-1)d)$ with $a = 2$: $S_2 - 1 = (4 + d) - 1 = 3 + d$, $S_4 = 2(4 + 3d) = 8 + 6d$, and $S_9 = \frac{9}{2}(4 + 8d) = 18 + 36d$. Since these are consecutive terms of an AP, $2(8 + 6d) = (3 + d) + (18 + 36d)$, giving $16 + 12d = 21 + 37d$, so $25d = -5$ and $d = -\frac{1}{5}$ (or $-0.2$).',
    array['d=-1/5','d = -1/5','-1/5','-0.2','25d=-5']
  ),
  (
    '11winter25_q09_b',
    '[
      {"code":"M1","criterion":"Find the 15th term of the first AP using 2 + 14d (with their d)."},
      {"code":"B1","criterion":"Find the second AP first term (14/5 or 2.8) or common difference (4) from correct d."},
      {"code":"M1","criterion":"Find the 15th term of the second AP using its first term and common difference."},
      {"code":"A1","criterion":"Obtain 58.8 and -0.8, and hence difference = 59.6 (or 298/5)."}
    ]'::jsonb,
    '59.6',
    'First AP 15th term: $u_{15} = 2 + 14\left(-\frac{1}{5}\right) = -0.8$. Second AP has first term $3 - 0.2 = 2.8$ and second term $8 + 6(-0.2) = 6.8$, so common difference $D = 6.8 - 2.8 = 4$. Its 15th term is $v_{15} = 2.8 + 14(4) = 58.8$. The difference is $58.8 - (-0.8) = 59.6$.',
    array['59.6','298/5','58.8','-0.8']
  ),
  (
    '31summer22_q05_a',
    '[
      {"code":"M1","criterion":"Use the factor theorem: substitute x = 2 into p(x) and equate to 0."},
      {"code":"A1","criterion":"Obtain 8a - 40 + 2b + 8 = 0 (or 4a + b = 16)."},
      {"code":"M1","criterion":"Differentiate p(x), substitute x = 2, and equate p''(2) to 0."},
      {"code":"A1","criterion":"Obtain 12a - 40 + b = 0 (or 12a + b = 40)."},
      {"code":"A1","criterion":"Solve simultaneously to obtain a = 3 and b = 4."}
    ]'::jsonb,
    'a = 3, b = 4',
    'Since $(x - 2)$ is a factor of $p(x)$, $p(2) = 8a - 40 + 2b + 8 = 0 \Rightarrow 4a + b = 16$. Differentiating gives $p''(x) = 3ax^2 - 20x + b$. Since $(x - 2)$ is also a factor of $p''(x)$, $p''(2) = 12a - 40 + b = 0 \Rightarrow 12a + b = 40$. Subtracting gives $8a = 24 \Rightarrow a = 3$, and hence $b = 16 - 12 = 4$.',
    array['a=3','b=4','a = 3','b = 4','4a+b=16','12a+b=40']
  ),
  (
    '31summer22_q05_b',
    '[
      {"code":"M1","criterion":"Divide 3x^3 - 10x^2 + 4x + 8 by (x - 2) or (x - 2)^2 (or use inspection)."},
      {"code":"A1","criterion":"Obtain quadratic factor 3x^2 - 4x - 4 (or linear factor 3x + 2 from dividing by (x - 2)^2)."},
      {"code":"A1","criterion":"State complete factorisation (3x + 2)(x - 2)^2."}
    ]'::jsonb,
    '(3x + 2)(x - 2)^2',
    'With $a = 3, b = 4$, $p(x) = 3x^3 - 10x^2 + 4x + 8$. Because $(x - 2)$ divides both $p(x)$ and $p''(x)$, $(x - 2)^2 = x^2 - 4x + 4$ is a factor. Dividing gives $3x^3 - 10x^2 + 4x + 8 = (x - 2)^2(3x + 2)$.',
    array['(3x+2)(x-2)^2','(3x + 2)(x - 2)^2','(x-2)^2(3x+2)','3x+2']
  )
on conflict (part_id) do update set
  mark_scheme = excluded.mark_scheme,
  final_answer = excluded.final_answer,
  worked_solution = excluded.worked_solution,
  forbidden_tokens = excluded.forbidden_tokens;
