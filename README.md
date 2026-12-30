# Foreshop

**See your decision play out before you make it.**

Foreshop is a business flight simulator for small shops. Ask "What if I raise prices 10% and hire someone?" and a copy of your shop opens next door. The same customers visit both, and you watch where the two days part ways.

![Two versions of the same café side by side, one with today's prices and one with prices raised by 10%](docs/images/street.jpg)

![A rival opens next door. A customer leaves the café for it, because it is cheaper](docs/images/rival.jpg)

![The same street seen from above, with rooftops, gardens, parked cars and a park](docs/images/neighbourhood.jpg)

![The floor plan of both cafés at noon. One barista fewer leaves twelve people waiting instead of seven](docs/images/floor-plan.jpg)

## What it does

- **Any shop.** Describe it in a sentence, upload a sales file or start from one of 15 kinds. Sales files are read in the browser and never uploaded.
- **The decisions owners really face.** Prices and offers, opening hours, staff, products and stock, seats, rent, wages, supplier costs, ads and delivery. Type a question or use sliders.
- **A rival that answers back.** Ask “What if a café opens next door and undercuts me by 10%?” The rival is a real shop in the same simulation. Customers choose between the two, and it answers your decision with whatever pays it best. You see what a price cut earns before and after that.
- **Honest answers.** Each test runs 160 possible futures and shows the whole spread, not one number. It also says what has to be true for the decision to pay, such as “as long as you lose fewer than 87 customers a week”.
- **The best choice.** Ask “What is the best price?” and it tries a range, then recommends one only if nearly every future agrees.
- **Customers you can talk to.** Click anyone in the street to see what they did in each shop and ask them why.
- **Reality checks.** Enter what really happened. Foreshop compares it with its prediction and learns how your customers react to prices.
- **Walk-in reports.** Share a link and anyone can walk into the decision.
- **Any device.** A picture shows at once while the 3D street loads. A floor plan with the same people stands in where 3D cannot run.

## How it works

Tested code calculates every number. The simulator follows each customer through the day: what they want, how long they will wait, and the price at which they leave. Both shops get the same people, so the difference comes from the decision and not from luck.

```mermaid
flowchart LR
  Q["“What if I raise prices 10%?”"] --> C[Checked change]
  C --> B[Copy of the shop with the change]
  A[The shop today] --> S1[Day after day, future 1 to 160]
  B --> S2[Day after day, future 1 to 160]
  P[The same customers] --> S1
  P --> S2
  S1 --> D[Difference in profit]
  S2 --> D
  D --> R[Likely result, the whole spread, and what has to be true]
```

AI reads questions, describes results and speaks for the customers. Its wording is thrown away if it contains a number the simulator did not produce. Without an AI key, built-in rules do all of this.

The simulator was scored against real sales it had not seen. It was off by 1.4% for a bakery's customers and 26.7% for a coffee machine's sales, and a plain average of the last eight weeks did slightly better on both. So it is no better than arithmetic at guessing an ordinary month. Its job is comparing two versions of the same month, and the accuracy page in the app says how much of that is proven. The numbers and method are in [docs/ACCURACY.md](docs/ACCURACY.md).

## Built with

TypeScript, Next.js, React, three.js, Postgres and Zod. The 3D people, shopfronts and signs are drawn in code. Other models and textures are free to use and listed in [CREDITS.md](CREDITS.md).

| Folder | What is in it |
|---|---|
| `src/engine` | The simulator. No dependencies, no screen, no AI |
| `src/insight` | Turns results into words, sales files into shops, and outcomes into lessons |
| `src/ask` | Reads questions and checks every change before it reaches the simulator |
| `src/scene` | The street in 3D and as a floor plan. Where people walk is worked out once for both |
| `src/server` | Accounts, permissions, saved shops, limits and the AI connection |
| `evals` | 620 questions with the answer each should get |
| `e2e` | A visitor's path through the finished site in a real browser |

## Run it

```bash
pnpm install
pnpm dev        # the app, at http://localhost:3000
pnpm test       # all tests
pnpm evals      # scores how well questions are read
pnpm accuracy   # scores the simulator against real sales it has not seen
pnpm build && pnpm e2e   # walks through the finished site in Chrome
```

Every push runs all of these checks on GitHub, against a real Postgres server.

No setup is needed. Data is saved in `.data`, and the AI parts use built-in rules. To use a real Postgres database or an AI key, copy `.env.example` to `.env.local` and fill in what you need.

## Put it online

Foreshop runs on free plans of [Vercel](https://vercel.com) and [Neon](https://neon.com).

1. Create a Neon project and copy its pooled connection string, the one with `-pooler` in the host name.
2. Import this repository into Vercel. It finds Next.js by itself.
3. In the Vercel project's environment variables, set `DATABASE_URL` to the Neon address and `VISITOR_SALT` to any long random text. Add `GEMINI_API_KEY` to turn on the AI parts.
4. Deploy. The database tables are created on the first visit.

Without `DATABASE_URL` the site refuses to start on Vercel, because it has nowhere to keep accounts.

Progress is tracked in [docs/PHASES.md](docs/PHASES.md), choices in [docs/DECISIONS.md](docs/DECISIONS.md) and open questions in [docs/QUESTIONS.md](docs/QUESTIONS.md).
