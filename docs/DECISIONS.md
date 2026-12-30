# Decisions

Why things are the way they are, newest last. Change one by adding a new entry that replaces it.

1. **Code calculates, AI explains.** Every number comes from tested code. Language models only turn questions into tests, describe results and voice the characters.
2. **The same customers visit both shops.** Each person's tastes, patience and arrival time come from one seed. The difference between the shops is therefore the decision, not luck.
3. **Results are ranges.** Each test runs 160 possible futures with different assumptions and reports the 10th, 50th and 90th percentile.
4. **Price sensitivity starts at 0.8.** A systematic review found 0.7–0.8 for food bought away from home (Andreyeva, Long and Brownell, 2010). A shop's own evidence then replaces it.
5. **Customers do not arrive in big bursts.** The first version assumed they did. The bakery data showed almost none, so the measured value is used.
6. **Accuracy is published even when it is bad.** Settings were fixed before looking at the scores and were not tuned afterwards.
7. **A new price is an adjustable belief.** After a real change, the shop's own sales update its price sensitivity. Noisy sales move it only slightly.
8. **The blue shop starts behind a shutter.** An empty second shop would raise questions. A shutter that asks "What would you change?" answers them and makes the first test feel like an opening.
9. **The acted-out day is typical, not random.** One random day can contradict the average result shown beside it.
10. **Lamps do not cast shadows.** Shadowed lamps cost too much, so outside surfaces ignore lamp light instead, which stops it leaking through walls.
11. **Only pixel density adapts to slow machines.** Models, light and people stay the same for everyone.
12. **The price warning starts at 15%.** The two real price changes we could check were 10.6% and 14.8%, so anything larger is untested.
13. **Sales files stay in the browser.** Only the totals needed to build the shop are saved, so a till export with customer details never reaches the server.
14. **Guests come first.** Anyone can build a shop and test a decision before being asked for an account.
15. **Strangers see "nothing here".** A shop someone may not open looks the same as one that does not exist.
16. **Beliefs are recalculated from all checked decisions.** Correcting or deleting one therefore removes its effect completely, and no evidence counts twice.
17. **Reports are frozen.** They store the result itself, so an improved engine never rewrites what was shared.
18. **Every price test carries a warning.** Price reactions are the least proven part, so the page says that next to the result instead of only on the accuracy page.
19. **People are drawn by our own code.** Every person is put together from shared parts, so a full shop costs little and each customer still looks different. Downloaded characters would be more lifelike but heavier, and harder to pose.
20. **No refracting glass.** It makes the whole scene draw twice. Plain see-through glass looks the same at this distance.
21. **The likely result is the average.** Replaces the 50th percentile in entry 3. The table beside it shows averages, and two different numbers for one thing cannot both be trusted.
22. **Refuse instead of approximating.** When a question includes a condition the simulator cannot honour, such as "on weekends only" for a price, it says so. A wrong test that looks right is worse than no test.
23. **Learning compares with the prediction.** A reality check measures how far the real result was from the simulated one, not from a formula. Queues and sold-out shelves are already in the simulation.
24. **Small shops only.** At most 1,000 customers a day. Beyond that a shop is run differently, and tests would be slow for everyone.
25. **Build only what the camera can see.** The camera always looks from the park towards the shops, so the backs of distant houses are left out. The whole town is a handful of merged shapes and costs almost nothing per frame.
26. **The visitor holds the camera.** Once someone turns or zooms the view, nothing moves it until they ask to see something else.
27. **Price sensitivity starts at 1.2.** Replaces entry 4. The published 0.7 to 0.8 is for every restaurant in a region raising prices together ([Allegretto and Reich](https://irle.berkeley.edu/wp-content/uploads/2016/11/Are-Local-Minimum-Wages-Absorbed-by-Price-Increases.pdf) use 0.71). A shop that does it alone loses more. No study of a single small shop was found, so this is a judgement, stated on the accuracy page.
28. **The break-even point comes first.** It depends only on what one customer is worth, not on how many we expect, so it stays true even if the price assumption is wrong.
29. **Ask when unsure.** Foreshop tests a question straight away only when every word, product and percentage was used. Otherwise it shows what it understood and waits. Softens entry 22: a partly understood question is now shown instead of refused.
30. **Guesses are labelled.** When a question leaves out a number, such as how many customers are students, a typical one is filled in and named next to the result.
31. **A choice is recommended only when at least 80% of futures agree.** Otherwise the comparison says there is no safe choice, even when one option has the highest average.
32. **Costs of ads are not judged.** Nobody can know what an ad brings, so the result says how many extra customers would pay for it.
33. **The first demo removes a barista.** A 10% price rise is now too close to call, which is honest but a poor first impression. One barista fewer saves wages, loses more in sales, and shows why in the queue.
34. **A picture first, then the street.** The 3D street was 7 MB, and is 2.9 MB since phase 13. On a slow phone connection that took 45 seconds before anything could be used. Now a photo of the street shows at once, questions can be tested without the 3D, and the street fades in when it is ready.
35. **One crowd, two drawings.** The floor plan and the 3D street share the code that decides where people walk. The floor plan is therefore a true view of the same day, and it is also what people without 3D get.
36. **Inline scripts stay allowed in the security policy.** Pages built ahead of time cannot carry a one-time code for each visitor, and building every page on request would slow the first visit. All text from users is escaped by React, and no script from another site can load.
37. **The server never trusts a saved decision.** A guest's decision is sent as a question and a change, and the server runs the test again before keeping it.
38. **Deleting an account deletes shops only it owned.** A shop with another owner stays with them.
39. **Browser tests run without 3D.** They show the floor plan, so they give the same result on a machine without a graphics chip.
40. **Break-even counts what one more customer really adds.** Refines entry 28. Goods prepared in advance are already paid for, so an extra customer who buys one adds its whole price. Something bought once has to earn its price back within a year. Delivery has no single number of customers, because every order costs a fee, so the result says what share of the orders has to come from new people.
41. **Every day, time, amount and count must be used.** Extends entry 29. A check compares the question with the finished test and asks when something in it is left over. It works whatever the cause of a misreading, so it also catches mistakes nobody has thought of yet.
42. **Comparisons leave out anything paid for up front.** A weekly profit next to a one-off price would rank the wrong one first. Those decisions are tested on their own, where the time to earn the money back is shown.
43. **Doubtful numbers are pointed out, never changed.** A month typed as a week or a missing zero is far more likely than a real tenfold change, but only the owner knows, so Foreshop says what looks wrong and keeps the number.
44. **Unseen questions are scored once.** Each new set is written separately, without seeing the rules, and its first score is kept before the rules learn from it. Only first scores are shown as evidence of understanding.
45. **Reword first, then read.** Slang, numbers in words, lists and self-corrections are put into plain words, and the rules read the plain version. Sentences that only say what is already true are set aside. Anything that could limit a change stays in.
46. **A condition always leads to a question.** "Only if", "unless", "instead of", "for members only" and "back to normal after that" name something a test may not keep. They are looked for in the owner's own words, before any rewording, so a mistake in the rewording cannot hide them.
47. **Nothing stands in front of the shops for long.** The street is there to show two shops, so cars, vans and people that would hide a shopfront fade or step aside, and vans turn off before they reach the shops.
48. **Today's shop shows every seat, up to 20.** Six places on the pavement stay free so that a change that adds seats can show them. The numbers always count every seat, drawn or not.
49. **Saving has a daily ceiling for the whole site.** Saving a shop or a test runs the simulator on the server, and free hosting allows only a few hours of server time a month. Each person can save 60 times a day and the site 200 times, set by `SAVES_DAILY_LIMIT`. Testing on the street runs in the visitor's browser and has no limit.
50. **No database address, no start on Vercel.** Without one, the site would keep accounts on a disk the host throws away. Failing at once with a clear message is better than losing people's work later.
51. **A rival is a real shop in the same simulator.** Extends entry 2. It has its own prices, hours, staff, seats and customers, and everybody who sets out picks one of the two shops, or neither. Customers lost to it are therefore a result. "A rival costs me 15% of my customers" still works for owners who want to choose the number themselves.
52. **How customers choose is an assumption, and it is said next to the result.** No record we have shows people choosing between two shops. The strength is set so that a copy of the shop next door takes about 11% of a café's customers, between the 2–5% found for burger restaurants and the 17% a supermarket lost to a Wal-Mart. Every simulated future draws its own strength.
53. **A rival that is already there moves nobody by itself.** Today's numbers already include it. People only reconsider when a price, a queue or an opening hour changes from what they are used to.
54. **The rival answers once, with what pays it best.** It tries doing nothing, matching prices, going 5% below them and staying open an hour longer than the owner. The best one on average over 32 futures wins. It keeps quiet when the decision moves less than 2% of its customers or when no answer is worth at least 0.5% of its sales. Price answers are only tried when the owner's prices moved. Code chooses, and AI never does.
55. **The result is what is left after the answer.** The headline says so ("Pays only until the rival undercuts you"), and the numbers from before the answer stand beside it.
56. **The rival stands beside the changed shop, in ochre.** The row reads today, with the change, rival, so people who switch cross between neighbours. Someone who switches is drawn once, in the shop they end up in. A rival a few minutes away is drawn in the same place, with its real distance on the sign.
57. **Only people who would have come are called your customers.** A cheaper rival also brings out people who would not have come to either shop. They count in the rival's sales, but not as customers the owner lost.

