# Hangr Replies

Answers to customers who text back. Installable on a phone from https://replies.hangr.au/.

- Static page on GitHub Pages. A push to `main` is a live deploy; bump `?v=` on `app.css` and `app.js` in `index.html`.
- Same logins as Hangr Ops. Data comes only through the `rp_*` functions and the `replies` edge function in the `hangr-ops` repo (migration 0144). Nothing is cached on the device.
- `sw.js` does notifications only. They show a first name, initial and store, never the message.
- `test/` runs the app offline on made-up people and fictional numbers. No customer details, keys or PINs in this repo.
