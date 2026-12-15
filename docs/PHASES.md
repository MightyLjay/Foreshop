# Phases

The log of what was built, what was checked and what is still weak. Each finished phase has a Git tag, so `git checkout phase-1` returns to that point.

| Phase | Status | Tag |
|---|---|---|
| 0. Check data, 3D assets and AI limits | Done | `phase-1` |
| 1. Engine and accuracy test | Done | `phase-1` |
| 2. Realistic 3D café | Done | `phase-2` |
| 3. Twin shops | Done | `phase-2` |
| 4. Questions, explanations and characters | Done, live AI untested | `phase-4` |
| 5. Any business from parts | | |
| 6. Accounts, reality check and walk-in reports | | |
| 7. 3D enhancement | | |

## Phase 0: checks

- **Sales data:** two real datasets marked public domain, listed in [CREDITS.md](../CREDITS.md). A well-known French bakery dataset was rejected because its license does not allow reuse.
- **3D assets:** Poly Haven models, textures and lighting, all CC0.
- **AI service:** the Gemini API has a free tier that includes Gemini 3.8 Flash and 3.5 Flash-Lite (checked 16 December 2026). Free-tier requests may be used to improve Google's products, so nothing personal may be sent.

## Phase 1: engine

**Built:** a seeded simulator that runs two versions of a shop with the same customers. It covers prices, opening hours, staffing, stock, new products and removed products.

**Checked:** 26 tests. Money adds up, nothing sells beyond its stock, the same seed gives the same result, and extreme input stays sensible.

**Accuracy:** see [ACCURACY.md](ACCURACY.md). Strong for a steady bakery, weak for a tiny, irregular coffee seller.

**Still weak**
- Only three hidden months for the bakery.
- Price response is tested on just two real events, and one of them went the other way.
- Demand outside current opening hours is an assumption.

## Phases 2 and 3: the 3D café and the twin shops

They are built as one scene, so they share a tag.

**Built:** a street with two identical units. The green one runs as it does today. The blue one is shuttered until a decision is tested, then opens with the change applied. People, queues, price boards, staff, stock on the shelves and the closed sign all come from the simulated day.

**How the 3D explains the result**
- The day shown is the most typical of 14 simulated days, not a random one.
- Key moments are the points where the two shops part ways. The camera visits each one, with a plain caption.
- Clicking a customer tells their story in both shops, because the same person visits both.

**Checked:** 10 new tests cover the typical day, key moments and running totals. Screens were checked at 1440 and 390 pixels wide.

**Speed:** 33 to 41 frames a second in a full-screen window on an AMD Radeon integrated chip that was also drawing an animated wallpaper. That was measured before props were simplified. Pixel density drops automatically if a chip falls behind.

**Still weak**
- People are stylised figures without faces.
- Only the café has been looked at closely.

## Phase 4: questions, explanations and characters

**Built**
- A question such as "open Sundays 10 to 4" becomes a checked list of changes. AI reads it when a key is set. Built-in rules read it otherwise.
- Explanations are written from the finished result. Any AI text that contains a number not found in the result is thrown away and the built-in wording is used.
- Customers can be asked about their visit. Their story is fixed by the simulation; only the wording is generated, and the card says so.
- Answers are remembered, and there are daily limits for each visitor and for the whole site.

**Checked:** 24 tests with a stand-in model that fails, invents products, invents numbers and returns rubbish. In each case the built-in rules take over.

**Not checked:** a real AI model. That needs a key (see QUESTIONS.md). Everything the site does today runs on the built-in rules.

**Question reading scores** (`pnpm evals`)

| Set | First run | Now |
|---|---|---|
| 61 ordinary questions | 57 | 61 |
| 24 messy questions, written before the rules were tuned | **9** | 24 |

The first-run column is the honest one. The rules were then improved using these same questions, so the second column does not say how they do on new ones.
