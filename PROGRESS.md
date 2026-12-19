# Progress

Phases 0 to 12 are on `main`. Phase 13 happens on the branch `feature/phase-13`. Details of each phase are in [docs/PHASES.md](docs/PHASES.md).

## Doing

Phase 13: five improvements

- [x] The 3D street is a smaller download
- [x] Unlikely numbers are pointed out before they are used
- [x] New, unseen ways of asking questions are understood
- [x] The town moves
- [x] More of a shop's seats are drawn
- [x] A check before going live: security review, limits for free hosting, and how to put it online

## Done

- [x] Phases 0 to 9
- [x] Phase 10: believable answers, break-even, "Do you mean…?", the best choice
- [x] Phase 11: offers, seats, costs, ads, delivery and rivals, in the numbers and in the street
- [x] Phase 12: works on any device, shares well, keeps a guest's work, and tests itself
- [x] A final review of everything, with all 12 problems it found fixed

## To improve

- The starting price reaction (1.2) is a judgement until better price data or a real shop is available.
- The break-even point values an extra customer within 10% of what the simulation finds, except in a grocery that gains customers: there it is 18% too high, because shelves run empty.
- A real language model has not been tried, because that needs a key.
- A condition on something else, such as "10% off tea only while the rent is high", is asked about, but the reading offered can be the wrong half of the sentence.
- Invitation and report links are stored as they are, while sign-in codes are stored only as a one-way code. A copy of the database would expose live share links.
- Answers the AI gave are kept for good. They are small, but nothing clears them yet.
- Visitors on one school or office network share one address, so they share 10 sign-ups a day.

## Questions for you

These are in [docs/QUESTIONS.md](docs/QUESTIONS.md), most important first.
