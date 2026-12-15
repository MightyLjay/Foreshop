# Phases

The log of what was built, what was checked and what is still weak. Each finished phase has a Git tag, so `git checkout phase-1` returns to that point.

| Phase | Status | Tag |
|---|---|---|
| 0. Check data, 3D assets and AI limits | Done | `phase-1` |
| 1. Engine and accuracy test | Done | `phase-1` |
| 2. Realistic 3D café | Next | |
| 3. Twin shops | | |
| 4. Questions, explanations and characters | | |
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
