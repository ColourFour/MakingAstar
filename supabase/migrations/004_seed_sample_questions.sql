-- Seed 2 verified multi-part CAIE 9709 past-paper questions (1 P1, 1 P3)
-- Source: /Users/sbrooker/repos/exam-bank-pipeline/output/json/question_bank.json
-- Provenance: 15winter25_q09 (9709/15/O/N/25 Q9) and 35summer25_q09 (9709/35/M/J/25 Q9)

insert into public.question_stems (
  id, paper, source_ref, exam_year, session_code, paper_variant, question_number,
  prompt_text, question_image_url, diagram_url, total_marks, active
)
values
  (
    '15winter25_q09',
    'P1',
    '9709/15/O/N/25 Q9',
    2025,
    'w',
    '15',
    '9',
    'In the expansion of $(p + qx)^4$, the coefficient of $x$ is equal to the coefficient of $x^2$. The constants $p$ and $q$ are both positive.' || E'\n\n' ||
    '(a) Find the ratio $p : q$. Give your answer in its simplest form. [3]' || E'\n' ||
    '(b) It is given that the coefficient of $x^3$ is $486$. Find the values of $p$ and $q$. [4]',
    null,
    null,
    7,
    true
  ),
  (
    '35summer25_q09',
    'P3',
    '9709/35/M/J/25 Q9',
    2025,
    's',
    '35',
    '9',
    '(a) Express $\dfrac{12x^2 + 55x - 2}{(3x - 2)(x + 6)}$ in partial fractions. [5]' || E'\n' ||
    '(b) Hence obtain the expansion of $\dfrac{12x^2 + 55x - 2}{(3x - 2)(x + 6)}$ in ascending powers of $x$, up to and including the term in $x^2$. [4]',
    null,
    null,
    9,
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
  (
    '15winter25_q09_a',
    '15winter25_q09',
    '(a)',
    1,
    'p1_series',
    'Find the ratio $p : q$. Give your answer in its simplest form.',
    3,
    3,
    null
  ),
  (
    '15winter25_q09_b',
    '15winter25_q09',
    '(b)',
    2,
    'p1_series',
    'It is given that the coefficient of $x^3$ is $486$. Find the values of $p$ and $q$.',
    3,
    4,
    '15winter25_q09_a'
  ),
  (
    '35summer25_q09_a',
    '35summer25_q09',
    '(a)',
    1,
    'p3_algebra',
    'Express $\dfrac{12x^2 + 55x - 2}{(3x - 2)(x + 6)}$ in partial fractions.',
    3,
    5,
    null
  ),
  (
    '35summer25_q09_b',
    '35summer25_q09',
    '(b)',
    2,
    'p3_algebra',
    'Hence obtain the expansion of $\dfrac{12x^2 + 55x - 2}{(3x - 2)(x + 6)}$ in ascending powers of $x$, up to and including the term in $x^2$.',
    3,
    4,
    '35summer25_q09_a'
  )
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
    '15winter25_q09_a',
    '[
      {"code":"M1","criterion":"Attempt to find either the term/coefficient in x (4p^3q) or x^2 (6p^2q^2) using binomial coefficients."},
      {"code":"DM1","criterion":"Equate the two coefficients and simplify to an equation equivalent to 2p = 3q with no x present."},
      {"code":"A1","criterion":"State p : q = 3 : 2 in simplest ratio form."}
    ]'::jsonb,
    '3:2',
    'By the binomial expansion of $(p+qx)^4$, the coefficient of $x$ is $\binom{4}{1}p^3q = 4p^3q$ and the coefficient of $x^2$ is $\binom{4}{2}p^2q^2 = 6p^2q^2$. Equating gives $4p^3q = 6p^2q^2$. Since $p, q > 0$, dividing by $2p^2q$ yields $2p = 3q$, so $\frac{p}{q} = \frac{3}{2}$ and therefore $p : q = 3 : 2$.',
    array['3:2','3 : 2','p:q=3:2','2p=3q','3/2']
  ),
  (
    '15winter25_q09_b',
    '[
      {"code":"B1","criterion":"Set the coefficient of x^3 equal to 486: 4pq^3 = 486."},
      {"code":"M1","criterion":"Substitute p = (3/2)q from part (a) into 4pq^3 = 486."},
      {"code":"A1","criterion":"Solve 6q^4 = 486 -> q^4 = 81 to obtain q = 3."},
      {"code":"A1","criterion":"Obtain p = 9/2 (or 4.5) and q = 3 with no negative solutions."}
    ]'::jsonb,
    'p = 9/2, q = 3',
    'The coefficient of $x^3$ is $\binom{4}{3}pq^3 = 4pq^3$, so $4pq^3 = 486$. From part (a), $p = \frac{3}{2}q$. Substituting gives $4\left(\frac{3}{2}q\right)q^3 = 6q^4 = 486$, hence $q^4 = 81$. Because $q > 0$, $q = 3$, and therefore $p = \frac{3}{2}(3) = \frac{9}{2}$.',
    array['q=3','q = 3','p=9/2','p = 9/2','p=4.5','p = 4.5','q^4=81','q^4 = 81']
  ),
  (
    '35summer25_q09_a',
    '[
      {"code":"B1","criterion":"State or imply the improper partial fraction form A + B/(3x - 2) + C/(x + 6)."},
      {"code":"M1","criterion":"Use a valid method (substitution, comparing coefficients, or polynomial division) to find a constant."},
      {"code":"A1","criterion":"Obtain one correct value among A = 4, B = 6, C = -5."},
      {"code":"A1","criterion":"Obtain a second correct value."},
      {"code":"A1","criterion":"Obtain all three values A = 4, B = 6, C = -5."}
    ]'::jsonb,
    '4 + 6/(3x - 2) - 5/(x + 6)',
    'Since numerator and denominator are both degree 2 with leading terms $12x^2$ and $3x^2$, write $\frac{12x^2 + 55x - 2}{(3x-2)(x+6)} \equiv A + \frac{B}{3x-2} + \frac{C}{x+6}$. Comparing $x^2$ coefficients gives $3A = 12 \Rightarrow A = 4$. Multiplying by $(3x-2)(x+6)$ gives $12x^2+55x-2 \equiv 4(3x-2)(x+6) + B(x+6) + C(3x-2)$. Setting $x = -6$ gives $12(36)-330-2 = 100 = -20C \Rightarrow C = -5$. Setting $x = \frac{2}{3}$ gives $12(\frac{4}{9}) + \frac{110}{3} - 2 = 40 = \frac{20}{3}B \Rightarrow B = 6$. Thus $4 + \frac{6}{3x-2} - \frac{5}{x+6}$.',
    array['A=4','B=6','C=-5','6/(3x-2)','-5/(x+6)','4 + 6/(3x - 2) - 5/(x + 6)']
  ),
  (
    '35summer25_q09_b',
    '[
      {"code":"M1","criterion":"Use binomial expansion for negative powers on (3x - 2)^(-1) or (x + 6)^(-1) up to x."},
      {"code":"A1FT","criterion":"Correct unsimplified expansion up to x^2 for the first partial fraction (FT on B)."},
      {"code":"A1FT","criterion":"Correct unsimplified expansion up to x^2 for the second partial fraction (FT on C)."},
      {"code":"A1","criterion":"Combine terms accurately to obtain 1/6 - (157/36)x - (1463/216)x^2."}
    ]'::jsonb,
    '1/6 - (157/36)x - (1463/216)x^2',
    'Rewrite $\frac{6}{3x-2} = -3\left(1 - \frac{3}{2}x\right)^{-1} = -3\left(1 + \frac{3}{2}x + \frac{9}{4}x^2 + \cdots\right) = -3 - \frac{9}{2}x - \frac{27}{4}x^2 + \cdots$ and $-\frac{5}{x+6} = -\frac{5}{6}\left(1 + \frac{1}{6}x\right)^{-1} = -\frac{5}{6}\left(1 - \frac{1}{6}x + \frac{1}{36}x^2 + \cdots\right) = -\frac{5}{6} + \frac{5}{36}x - \frac{5}{216}x^2 + \cdots$. Adding $4$ gives $\left(4 - 3 - \frac{5}{6}\right) + \left(-\frac{9}{2} + \frac{5}{36}\right)x + \left(-\frac{27}{4} - \frac{5}{216}\right)x^2 = \frac{1}{6} - \frac{157}{36}x - \frac{1463}{216}x^2$.',
    array['157/36','1463/216','1/6 - (157/36)x - (1463/216)x^2']
  )
on conflict (part_id) do update set
  mark_scheme = excluded.mark_scheme,
  final_answer = excluded.final_answer,
  worked_solution = excluded.worked_solution,
  forbidden_tokens = excluded.forbidden_tokens;
