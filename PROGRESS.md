# Progress

Phases 0 to 13 are on `main`. Phase 14 is finished on the branch `feature/phase-14` and not merged yet. Details of each phase are in [docs/PHASES.md](docs/PHASES.md).

## Doing

Going live

- [ ] Free accounts on Vercel and Neon, which only the owner can create
- [ ] The site online, with a public link

## Done

- [x] Phases 0 to 9
- [x] Phase 10: believable answers, break-even, "Do you mean…?", the best choice
- [x] Phase 11: offers, seats, costs, ads, delivery and rivals, in the numbers and in the street
- [x] Phase 12: works on any device, shares well, keeps a guest's work, and tests itself
- [x] A final review of everything, with all 12 problems it found fixed
- [x] Phase 13: a lighter street, warnings about slips, new ways of asking, a moving town and more seats
- [x] A check before going live: security review, limits for free hosting, and how to put it online
- [x] Phase 14: a rival that is a real shop, takes customers and answers back

## Proposed, not agreed

- [ ] **Phase 15: What went wrong?** An owner loads the sales from before and after a drop, and the simulator runs backwards. It tests each suspect (price, hours, staff, stock, a rival, quieter weeks) and shows the evidence for each. When two causes fit equally well, it says that it cannot tell. It is scored on made-up shops with a planted cause, and the score is published. Sales files stay in the browser.
- [ ] **Phase 16: A plan that survives.** It searches combinations of changes and tests the best ones against a rival opening, higher costs and a quiet season. It recommends a plan only if it holds in most futures.

## To improve

- How customers split between two shops and how a rival reacts are assumptions. One real shop with a new rival nearby would be the first evidence.
- The rival answers once. Two shops that keep answering each other could end in a price war, which is not simulated.
- The 60 frames a second still have to be confirmed in a real window with three shops.

- The starting price reaction (1.2) is a judgement until better price data or a real shop is available.
- The break-even point values an extra customer within 10% of what the simulation finds, except in a grocery that gains customers: there it is 18% too high, because shelves run empty.
- A real language model has not been tried, because that needs a key.
- A condition on something else, such as "10% off tea only while the rent is high", is asked about, but the reading offered can be the wrong half of the sentence.
- Invitation and report links are stored as they are, while sign-in codes are stored only as a one-way code. A copy of the database would expose live share links.
- Answers the AI gave are kept for good. They are small, but nothing clears them yet.
- Visitors on one school or office network share one address, so they share 10 sign-ups a day.

## Questions for you

These are in [docs/QUESTIONS.md](docs/QUESTIONS.md), most important first.
