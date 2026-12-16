# Foreshop

**See your decision play out before you make it.**

Foreshop is a business flight simulator for small shops. Ask "What if I raise prices 10% and hire someone?" and a copy of your shop opens next door. The same customers visit both, and you watch where the two days part ways.

![Two versions of the same café side by side, one with today's prices and one with prices raised by 10%](docs/images/street.jpg)

![The same street seen from above, with rooftops, gardens, parked cars and a park](docs/images/neighbourhood.jpg)

## What it does

- **Any shop.** Describe it in a sentence, upload a sales file or start from one of 15 kinds. Sales files are read in the browser and never uploaded.
- **Four kinds of decisions.** Prices, opening hours, staff, and products and stock. Type a question or use sliders.
- **Honest answers.** Each test runs 160 possible futures and shows the whole spread, not one number. If a question cannot be tested, it says so.
- **Customers you can talk to.** Click anyone in the street to see what they did in each shop and ask them why.
- **Reality checks.** Enter what really happened. Foreshop compares it with its prediction and learns how your customers react to prices.
- **Walk-in reports.** Share a link and anyone can walk into the decision.

## How it works

Tested code calculates every number. The simulator follows each customer through the day: what they want, how long they will wait, and the price at which they leave. Both shops get the same people, so the difference comes from the decision and not from luck.

AI reads questions, describes results and speaks for the customers. Its wording is thrown away if it contains a number the simulator did not produce. Without an AI key, built-in rules do all of this.

The simulator was scored against real sales it had not seen. Its average error was 1.4% for a bakery's customers and 26.7% for a coffee machine's sales, where simply repeating last month did slightly better. Both results, and how they were measured, are in [docs/ACCURACY.md](docs/ACCURACY.md).

## Built with

TypeScript, Next.js, React, three.js, Postgres and Zod. The 3D people, shopfronts and signs are drawn in code. Other models and textures are free to use and listed in [CREDITS.md](CREDITS.md).

| Folder | What is in it |
|---|---|
| `src/engine` | The simulator. No dependencies, no screen, no AI |
| `src/insight` | Turns results into words, sales files into shops, and outcomes into lessons |
| `src/ask` | Reads questions and checks every change before it reaches the simulator |
| `src/scene` | The street in 3D |
| `src/server` | Accounts, permissions, saved shops, limits and the AI connection |
| `evals` | 136 questions with the answer each should get |

## Run it

```bash
pnpm install
pnpm dev        # the app, at http://localhost:3000
pnpm test       # all tests
pnpm evals      # scores how well questions are read
pnpm accuracy   # scores the simulator against real sales it has not seen
```

No setup is needed. Data is saved in `.data`, and the AI parts use built-in rules. To use a real Postgres database or an AI key, copy `.env.example` to `.env.local` and fill in what you need.

Progress is tracked in [docs/PHASES.md](docs/PHASES.md), choices in [docs/DECISIONS.md](docs/DECISIONS.md) and open questions in [docs/QUESTIONS.md](docs/QUESTIONS.md).
