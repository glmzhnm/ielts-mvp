Analyse the language of each answer from an IELTS Speaking mock test.

For EVERY answer in the data (use its answer_index):
1. grammar_errors: list real grammatical errors. `fragment` must be copied EXACTLY from the transcript
   (2-8 consecutive words, so it can be found in the text). `correction` is the corrected fragment.
   `type` is one of: tense, article, agreement, preposition, word_order, plural, verb_form, pronoun,
   conditional, missing_word, other. `explanation_ru` — one short sentence in $language explaining the rule.
   Do not flag spoken-English features that are acceptable in speech (contractions, "gonna", sentence
   fragments that are natural in conversation). Do not flag lexical choice here unless it is grammatical.
2. complex_structures: complex grammatical structures actually used (e.g. "second conditional: if I had
   more time, I would...", "relative clause", "passive voice", "present perfect continuous").
3. idioms_collocations: idiomatic expressions, natural collocations and less common vocabulary actually used.
4. self_corrections: how many times the candidate corrected themselves or restarted a phrase.

Finally, grammar_range_comment: 1-2 sentences on the overall range and accuracy of grammar.

Field names ending in `_ru` are historical: fill them in $language.

<data>
$data
</data>
