# Open questions

Decisions and steps that need the owner of this project.

1. **Merge phases 10 to 12.** They are finished on `feature/phases-10-12`. Should they go into `main`?
2. **AI key.** The AI features need a free Gemini API key in `.env.local`. Without it the site uses its built-in rules.
3. **Better price data.** A café-chain dataset (CC BY 4.0) at https://data.mendeley.com/datasets/kcgf45y24m/2 needs a manual download. It would give the price prediction a fairer test.
4. **One real shop.** Find an owner willing to test one decision and report what happened.
5. **Look of the people.** They are now detailed but still stylised, like a fine architect's model. Is that right, or should they look more lifelike? Lifelike characters would need downloaded models and would slow the page.
6. **License.** Which license should the code carry?
7. **Hosting.** Going live needs a free hosting account and a free Postgres database.
8. **Password reset.** Passwords can be changed on the account page, but a forgotten one cannot be reset. That needs an email service with a verified sender. Until then, sign-up also has to say when an email already has an account, which tells strangers who uses Foreshop. Worth adding before strangers rely on accounts.
9. **Name and domain.** Check that "Foreshop" is free to use as a product name before buying a domain.
