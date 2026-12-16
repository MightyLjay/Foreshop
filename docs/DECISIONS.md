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
