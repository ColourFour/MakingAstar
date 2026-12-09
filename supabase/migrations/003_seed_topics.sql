-- Seed official CAIE 9709 Pure Mathematics 1 (P1) & Pure Mathematics 3 (P3) syllabus topics
-- Matches /Users/sbrooker/repos/exam-bank-pipeline/exam_bank_taxonomy/caie_9709_syllabus_topics.v1.json

insert into public.topics (id, paper, code, name, sort_order, active)
values
  -- Paper 1: Pure Mathematics 1
  ('p1_quadratics',         'P1', '1.1', 'Quadratics',          1, true),
  ('p1_functions',          'P1', '1.2', 'Functions',           2, true),
  ('p1_coordinate_geometry','P1', '1.3', 'Coordinate geometry', 3, true),
  ('p1_circular_measure',   'P1', '1.4', 'Circular measure',    4, true),
  ('p1_trigonometry',       'P1', '1.5', 'Trigonometry',        5, true),
  ('p1_series',             'P1', '1.6', 'Series',              6, true),
  ('p1_differentiation',    'P1', '1.7', 'Differentiation',     7, true),
  ('p1_integration',        'P1', '1.8', 'Integration',         8, true),

  -- Paper 3: Pure Mathematics 3
  ('p3_algebra',                              'P3', '3.1', 'Algebra',                               1, true),
  ('p3_logarithmic_and_exponential_functions','P3', '3.2', 'Logarithmic and exponential functions', 2, true),
  ('p3_trigonometry',                         'P3', '3.3', 'Trigonometry',                          3, true),
  ('p3_differentiation',                      'P3', '3.4', 'Differentiation',                       4, true),
  ('p3_integration',                          'P3', '3.5', 'Integration',                           5, true),
  ('p3_numerical_solution_of_equations',      'P3', '3.6', 'Numerical solution of equations',       6, true),
  ('p3_vectors',                              'P3', '3.7', 'Vectors',                               7, true),
  ('p3_differential_equations',               'P3', '3.8', 'Differential equations',                8, true),
  ('p3_complex_numbers',                      'P3', '3.9', 'Complex numbers',                       9, true)
on conflict (id) do update
set
  paper = excluded.paper,
  code = excluded.code,
  name = excluded.name,
  sort_order = excluded.sort_order,
  active = excluded.active;
