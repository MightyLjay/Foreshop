# Phases

The log of what was built, what was checked and what is still weak. Each finished phase has a Git tag, so `git checkout phase-1` returns to that point.

| Phase | Status | Tag |
|---|---|---|
| 0. Check data, 3D assets and AI limits | Done | `phase-1` |
| 1. Engine and accuracy test | Done | `phase-1` |
| 2. Realistic 3D café | Done | `phase-2` |
| 3. Twin shops | Done | `phase-2` |
| 4. Questions, explanations and characters | Done, live AI untested | `phase-4` |
| 5. Any business from parts | Done, live AI untested | `phase-6` |
| 6. Accounts, reality check and walk-in reports | Done | `phase-6` |
| 7. 3D enhancement | Done | `phase-7` |
| 8. Review and repair | Done | `phase-8` |
| 9. The neighbourhood | Done | `phase-9` |
| 10. Answers worth trusting | Done, live AI untested | `phase-10` |
| 11. The decisions owners really face | Done | `phase-11` |
| 12. Any device, any visitor | Done | `phase-12` |
| 13. Five improvements | Done | `phase-13` |
| 14. The street answers back | Done, not merged yet | |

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

**Still weak** (both improved in phase 7)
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
| 25 tricky questions, collected in phase 8 because they were misread | 0 | 25 |
| 26 new questions, written before the phase 8 changes | **20** | 26 |

The first-run column is the honest one. The rules were then improved using these same questions, so the second column does not say how they do on new ones.

## Phases 5 and 6: any business, accounts, reality checks and reports

They share a tag because saving a built shop needs accounts.

**Built**
- **Any business.** A sentence, a till export or one of 15 ready-made kinds becomes a shop. Every number and material can then be changed while the street updates beside it.
- **Sales files.** CSV and Excel files are read in the browser and never uploaded. Columns are guessed, shown and can be corrected. Prices, popularity, busy days and busy hours come from the file. Costs, staff and rent are guesses, and the page says so.
- **Accounts.** Owners and viewers, with single-use invitation links that last seven days. Guests can build and test without an account, and their shop stays in their browser until they save it.
- **Reality check.** Owners enter what happened after a decision. It is compared with the prediction plus ordinary ups and downs, then updates how strongly that shop's customers react to prices.
- **Walk-in reports.** A link opens the decision as a street anyone can walk into. The result is stored, so it never changes after sharing. Links can be switched off.
- **Accuracy page.** Every test result, good and bad, at `/proof`.

**Checked**
- 86 new tests: all 15 kinds in three currencies, messy sales files, permissions between strangers, viewers and owners, used and expired invitations, and the learning step.
- The whole journey was clicked through in a browser: describe a bakery, test a price, create an account, save, share, open the report as a stranger, enter real numbers, invite a second person and join as a viewer.
- A 3,636-row Excel file was imported. It has a title above the headers and a total at the bottom.

**Found and fixed while checking**
- Price tests of 15% or less carried no warning, although one of the two real price changes was predicted in the wrong direction. Every price test now says so.
- The reality check drew a dot outside the predicted band while calling it "within the expected range". Both bands are now drawn.
- An imported kiosk started with a whole café's payroll and lost money every week. Staff and rent are now sized to the imported sales.

**Still weak**
- There is no password reset, because that needs an email service.
- Costs and rent are rough guesses until an owner corrects them.
- One bad real-life number can be entered by mistake. It can be corrected, but nothing flags it.

## Phase 7: 3D enhancement

**Built**
- **People** have faces, hair, hands, layered clothes, aprons, headscarves and bags. They shift their weight, look around, check their phones in the queue, carry parcels home and have a cup in front of them when seated.
- **The shops** have framed prints, shelves of jars, slatted counters, brass sign lamps and a board on the pavement. The board shows the best seller, with a changed price in yellow and the old one crossed out.
- **The street** has front doors, curtained windows, trees, a bicycle, drainpipes and a parapet. At dusk the signs, street lamps and some rooms light up.

**Checked**
- All 15 kinds of shop were photographed and compared side by side.
- The real site was checked at 1600, 1280 and 390 pixels wide, including clicking a customer.
- Full window (1896 by 988) on an AMD Radeon integrated chip, production build: 44 frames a second.

**Found and fixed while checking**
- The glass in two downloaded models made the whole scene draw twice in every frame. Plain glass looks the same and raised the rate from about 30 to 44.
- A new roof sat behind the opening headline and made it unreadable. A parapet replaced it.
- The cooker hoods and the drinks machine hid price boards in three kinds of shop.

**Still weak**
- Below 60 frames a second on integrated graphics.
- The far side of the street is empty. The camera limits keep it out of view. (Solved in phase 9.)

## Phase 8: review and repair

Two independent reviews read the whole code base, one for security and one for correctness. They reported 25 problems. All but one are fixed. The last one, sign-up revealing which emails have accounts, needs an email service.

**Questions that were misread.** The worst kind of problem, because the result looked right but answered something else.
- "10% off for students" cut every price, "hire 2 more baristas on Saturdays" hired them all week, and "raise everything except tea" raised only tea. Foreshop now either does exactly what was asked or says what it cannot test.
- "Cut coffee by 10% and tea by 5%" raised tea. The second part now follows the first.
- "Add iced coffee for $4" changed the price of filter coffee instead of adding a product.
- "₱2,500" was read as ₱2.

**Results**
- The headline used the middle result and the table used averages, so they could disagree by a fifth. Both now use averages.
- A reality check that matched the prediction exactly still changed what the shop had learned. It no longer does.
- A shop with too few staff for its customers was given an endless hidden crowd, which made hiring look far too profitable. The crowd is now limited, and the builder says when the staff entered could not serve the customers entered.
- New products were said to attract people "for the lower prices".

**Sales files**
- One stray sale on a Sunday opened the shop every Sunday.
- Files with one row per product per day were read as a few customers with huge baskets. They are now recognised, and customers are estimated from the usual basket.
- Files without times hired staff for a rush at noon that did not exist.
- "1,200" typed into a number box became 1.2.

**Security**
- A removed owner could return with an unused invitation. Removing someone now cancels open invitations.
- A huge shop could keep the server busy for a minute. Customers are limited to 1,000 a day, long tests take turns with other visitors, and each account has a daily limit.
- Requests are cut off as soon as they are too large, instead of after they have been read.
- Visitor limits could be dodged by sending a made-up address.

**Use**
- "Meet a customer" introduces someone with the keyboard alone, and the camera goes to them.
- Customers used to walk out while someone was still talking to them. The day now waits until the conversation is closed.
- The decisions page could say that results support the first assumption right above a check saying the opposite.
- Choosing another weekday while a test was running made the result disappear.
- "Close at 4" kept a shop open longer on days that ended at 2.
- On phones, a customer's card covered the customer.
- Editing a shop for a long time slowly filled the graphics memory.

**Checked**
- 170 tests, all passing.
- An automatic accessibility check on every page at 1440 and 390 pixels wide, and on the result and slider panels: no problems found.
- Full window (1896 by 988) on an AMD Radeon integrated chip, production build: 42 frames a second.
- 30 edits in a row in the builder leave the number of textures in graphics memory unchanged.

**Still weak**
- A real AI model has still not been tried, because that needs a key.
- Price predictions rest on two real price changes, and one of them went the other way.
- Built-in rules will still misread some wordings nobody has thought of. The change being tested is always shown in plain words above the result.

## Phase 9: the neighbourhood

Zooming out used to show a thin wall with floating chimneys, an empty sky and the edge of the ground.

**Built**
- **The shops' own row** has a slate roof with chimneys, dormers and skylights, side walls and back gardens.
- **The town** has rows of houses, side streets, sheds, gardens, parked cars, a church and a town hall. Its clock shows the simulated time.
- **A park** lies across the road, with paths, flower beds, hedges, benches and lamps. Trees that would stand in front of the shops fade away.
- **The sky** is painted and follows the time of day, with clouds, hills and haze. House windows light up at dusk.

**Found and fixed while checking**
- Between 900 and 1240 pixels wide, the panels under the result were squashed and a button stuck out. They now stack.
- The loading cover lifted, came back and lifted again more than ten times. Files arrived one after another, and the street was rebuilt for each. Everything is now downloaded at once and the cover lifts once, when the first complete picture is on screen.
- A view the visitor had turned or zoomed was taken away by the guided tour or by a panel changing height. It now stays until they choose another, and pressing "Both" again returns to the start.
- The street was redrawn on every edit, and each time left two shapes behind in graphics memory.
- The opening headline crossed the new roofs. The opening view now leaves clear sky behind it.

**Checked**
- 180 tests, all passing. New ones cover the layout: no two houses overlap, no tree stands in a house or on the main road, and the view of the shops stays clear.
- The real site at 1896, 1440, 992 and 390 pixels wide, zoomed right out and turned both ways, at midday and at closing time, with and without reduced motion.
- The automatic accessibility check found no problems on any page.
- Full window (1896 by 988) on an AMD Radeon integrated chip, production build: 57 to 60 frames a second. The version before, measured the same day, gave 56 to 60.
- The first complete picture appears after 5 to 6.5 seconds on that computer.

**Still weak**
- Nothing is built behind the camera, so the view cannot turn all the way round.
- Cars are parked. Nothing moves in the town except people near the shops.
- The scene has not been tried on a real phone, only at phone size on a computer.

## Phase 10: answers worth trusting

A review of the whole system found that some answers could not be believed: almost every price rise looked profitable, adding a $5,000 item to the menu drove regulars away, and only 9 of 50 new everyday questions were understood.

**Fixed in the simulator**
- **Price reaction** starts at 1.2 instead of 0.8. The old number describes a whole industry raising prices together, not one shop doing it alone.
- **New products** that cost too much are simply not bought. Before, they cost the shop its regulars.
- **Closed doors.** About a quarter of the people who find the shop closed now come at another time.

**Built**
- **What has to be true.** Every result says how many customers a decision can lose, or must win, before it stops paying. An owner can check that number against real life.
- **"Do you mean…?"** When a word was not understood or a number had to be filled in, Foreshop shows its reading and waits for a yes.
- **The best choice.** "What is the best price?" or "5% or 10%?" now tries every option and shows its whole range. It says "No safe choice here" when a gain could as easily be a loss.
- **Fairer accuracy page.** It now includes the simple guess that beats the simulator, and says what changed and why.

**The language model, when a key is set**
- An answer is remembered only after it has passed its checks.
- Each sentence of an explanation must match one fact, including its number and its direction.
- Both models together now answer before the page stops waiting.

**Checked**
- 306 questions with known answers. Two sets of 60 were written without any knowledge of the rules: 37 right on the first, then 47 on the second after improvements.
- 217 tests, including the break-even point worked out a second way.

**Still weak**
- No study we found measures how customers of one small shop react to its prices, so 1.2 remains a judgement.
- The second unseen set still had two misreadings that went through without a question. Both are fixed, but others will exist.

## Phase 11: the decisions owners really face

**Built**
- **More kinds of decisions.** Happy hours and other offers, staff on single weekdays, seats, rent, wages, supplier costs, ads, delivery, a rival nearby and busier or quieter weeks. Before, only prices, hours, staff and products could be tested.
- **They can be seen in the street.** Extra seats appear as pavement tables, a shop that delivers has a bike with a box outside, and the chalkboard announces the offer with its times.
- **The right people.** Both shops show the number of staff for the weekday on screen, not the weekly average.
- **Sliders** for seats, supplies, pay, bills and visitors, under "Costs, seats and customers".
- **Key moments** for an offer starting and for the fullest point of the day.
- Cafés, burger bars and bars start with a realistic number of seats.

**Found and fixed**
- A change with almost no effect showed odds and a chart for a $1 difference. It now says why nothing changes, for example that the seats are never all taken.
- Thoughts of people at the edge of a phone screen were cut off.

**Still weak**
- How many customers an ad, a rival or delivery brings is chosen by the owner. Foreshop cannot predict it.
- At most 16 seats are drawn. The simulation counts all of them.

## Phase 12: any device, any visitor

**Built**
- **Opens at once.** A photo of the street shows while the 3D street loads, and questions can be tested without waiting for it. On a slow phone connection (1.6 Mbps) the headline shows after 0.2 seconds and the page is complete after 3. Before, nothing could be used for 45 seconds.
- **A floor plan.** The same shops and people from above. It stands in when a browser has no 3D or a download fails, and anyone can choose it.
- **A guest keeps their decision.** Signing up now saves the decision on screen together with the shop. Before, only the shop was kept.
- **An account page** to change the password, which signs out every other device, or to delete the account.
- **Links that explain themselves.** A shared report shows its question and answer in a chat preview.
- **Security headers,** including a policy that stops scripts from other sites, and pages for errors and wrong addresses.
- **Checks on every push.** GitHub runs the types, the tests against a real Postgres server, the 340 questions, the build, and a visitor's path in a real browser.

**Found and fixed**
- People who arrived together stood in the same spot in the line, and the next customer stepped up before the last one had left the till.
- Pressing "Test it" while another test was running did nothing.
- A saved decision that was too close to call was shown in red.
- Several servers starting together could set up the database at the same time.
- Charts grew too large on tablets, and marks on the timeline could cover each other.

**Found by a final review and fixed**
- 29 everyday questions were tested as something else without asking, such as "3 baristas on Saturdays" read as three more. Any day, time, amount or count that the test does not use now leads to "Do you mean…?".
- The slider for rent and bills sent the whole new bill as an extra cost.
- The break-even point was wrong for shops that prepare goods in advance, ignored the price of a new machine, and moved with the number of delivery orders that was assumed.
- "5% cheaper or a new machine?" was ranked without the cost of the machine. Such comparisons are now refused, with the reason.
- A decision set with many sliders could not be saved, because its description was too long.
- If saving the shop failed right after signing up, trying again asked to sign up a second time.
- Two owners deleting their accounts at the same moment could leave a shop that nobody owned.

**Checked**
- Ten pages at four widths, with no accessibility problems found by axe and no sideways scrolling.
- No 3D, a broken download and a phone without 3D all show the floor plan.
- The frame rate is the same as before this phase.

**Still weak**
- The 3D street is still a 7 MB download. Fixed in phase 13.
- A forgotten password cannot be reset until there is an email service.

## Phase 13: five improvements

A look over the whole system named five weaknesses. All five are done.

- **Less than half the download.** The 3D models were compressed and their textures made smaller. A first visit fetches 2.90 MB instead of 6.95 MB, and pictures of the street before and after look the same.
- **Numbers that look like a slip are pointed out.** When an owner builds a shop or enters real sales, a month typed as a week, a missing zero, a cost above its price or more customers than the staff could serve is named next to the number. Nothing is refused, because only the owner knows.
- **New ways of asking are understood.** Three new sets of 60 questions were written separately, without seeing the rules: hurried phone messages, careful full sentences with numbers written as words, and twelve kinds of owner from voice typing to memos. The first two were scored before any change and the third after the rules had learned from them. A rewording step now puts slang, numbers in words, lists and self-corrections into plain words, and sets aside background such as "we have two baristas". A condition such as "only if it rains" always leads to "Do you mean…?".
- **The town moves.** Cars and vans drive past, people walk along the far pavement and through the park or sit on its benches, and birds circle the church spire by day. Anything that would hide a shopfront steps aside. With reduced motion turned on, the town stands still.
- **More seats are drawn.** A café showed at most 16 seats, so an 18-seat shop drew 10 and most of "add 8 seats" was invisible. Stools at a wall ledge, a corner table and two benches under the window make room for 26. Today's shop shows all of its seats up to 20, and a change can add six more.

| Unseen set | First score | Wrong, all caught by "Do you mean…?" | Now |
| --- | --- | --- | --- |
| Hurried phone messages | 28 of 60 | 16 | 60 |
| Careful full sentences | 24 of 60 | 16 | 60 |
| Twelve kinds of owner | **35** of 60 | 11 | 60 |

The same third set scored 28 with the rules from before this phase, so the gain is real, if smaller than the "Now" column suggests. All 520 questions with known answers are read right, and even the slowest of about 1,000 odd questions is read in a few hundredths of a second.

**Checked**
- Types, lint, formatting, 374 tests, the 520 questions, the build and a visitor's path in a real browser.
- Every page at four widths, with no accessibility problems found by axe and no sideways scrolling.
- 648 questions with a condition glued on, such as "but only if Costa closes": none is tested without asking first, unless the added words change nothing.
- The street still runs at 60 frames a second with the moving town and the extra seats.

**A check before going live**
- A fresh security review found no way into another person's shop, no leaks in error messages, and forged requests from other sites refused. It found five smaller problems, all fixed: no limit on saves for the whole site, no limit on invitation links, an owner's link that could not make a viewer an owner, a sign-in limit checked in the wrong order, and a missing database address that would only show as errors once online.
- Four question wordings were read badly but still asked first: "add 8 seats but only if it rains", "put 4 tables outside", "sales drop by 10%" and "but not if…". All four are fixed.
- The README says how to put Foreshop online with free Vercel and Neon plans.

**Still weak**
- The rules still meet wording they have not seen. The free AI reader is meant for those, and it is still untested without a key.
- A shop with more than 20 seats does not show all of them.
- A forgotten password cannot be reset until there is an email service.

## Phase 14: the street answers back

A rival used to be a number the owner had to guess. Now it is a shop.

- **A rival is really simulated.** It runs in the same engine with its own prices, hours, staff, seats and customers. Each customer weighs price, waiting time, distance and habit, and picks one shop or neither.
- **It answers.** After a decision the rival tries doing nothing, matching the prices, going 5% below them and staying open longer, and takes what pays it best. The result shows all four, with what each earns the rival and leaves the owner.
- **Before and after its answer.** Three columns stand side by side, and the headline names the catch. A café that cuts its prices by 10% beside an equal rival earns about $490 more a week, until the rival goes 5% below it. Then it earns about $840 less than today.
- **It stands in the street.** The rival has its own ochre shopfront. People who switch cross over from one door to the other and say why, its new prices appear on its board, and its answer is a moment the camera visits. The floor plan shows the same.
- **What could I do about it?** When a rival opens or cuts its prices, four replies are one click away: match it, go below it, open longer or add staff.
- **Questions about rivals are understood.** Two new sets were written without seeing the rules and scored before any change.

| Unseen set | First score | Wrong | Caught by "Do you mean…?" | Now |
| --- | --- | --- | --- | --- |
| Rivals, everyday wording | 40 of 60 | 13 | 10 | 60 |
| Rivals, harder wording | 18 of 40 | 12 | 11 | 40 |

**Checked**
- Results without a rival are exactly what they were, compared for 13 decisions in three shops.
- The same question gives the same result, both shops' books add up, nobody buys in two shops, and a rival that changes nothing moves nobody.
- 410 unit tests, all 620 questions, the build, a visitor's path in a real browser and 40 page checks.
- A first visit downloads 2.92 MB, up from 2.90 MB. The third shop reuses the models of the other two.
- With an answering rival, a test takes 2.5 seconds for the café and 4.7 for the grocery on the laptop it was built on. Without one it takes 1.1 and 1.9.

**Still weak**
- How customers split and how a rival reacts are assumptions. The result, this log and the accuracy page all say so.
- The rival starts as a copy of the owner's shop, and it answers only once.
- The second set was read right less than half the time at first, so new wording about rivals will still be missed. Nearly all of those misreadings lead to a question.
- The frame rate was compared without a window, because the screen was asleep: 35 frames a second with two shops and 33 to 35 with three. The usual 60 in a real window still has to be confirmed.
