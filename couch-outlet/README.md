# Couch Outlet by Jack

A store for resale couches with a private admin page for inventory, orders, sales, expenses and profit.

## Run it on your computer

Needs [Node.js](https://nodejs.org) 22.13 or newer. There is nothing to install.

```bash
cd couch-outlet
npm start
```

The admin password is `JACK` unless you set `ADMIN_PASSWORD`. **Before the store goes online, set
`ADMIN_PASSWORD` to a long password:** the admin holds customers' names, phone numbers and addresses.

- Store: http://localhost:3000
- Admin: http://localhost:3000/admin

## First steps in the admin

1. **Settings:** add your phone, email, address, hours and delivery fee.
2. **Inventory:** add couches with photos (or load the sample couches to look around, then delete them).
3. **Orders:** when a customer has paid, press "Paid and complete". Only then does it count as profit.
4. **Record sale** (in Inventory) is for couches sold in person or on Marketplace.
5. **Expenses:** gas, storage, ads and so on.

Profit = sales − what those couches cost you (purchase + cleaning) − other expenses.

## Putting it online

This needs a host that runs Node **and keeps files on disk** (for example Render with a disk,
Railway with a volume, or a small VPS). A static host such as GitHub Pages or Netlify will not work.

| Setting | Value |
| --- | --- |
| `ADMIN_PASSWORD` | a long password (otherwise it is `JACK`) |
| `DATA_DIR` | the folder on the persistent disk |
| `TRUST_PROXY` | `1` when the host sits in front of your app |
| `PORT` | usually set by the host |

Use HTTPS (the hosts above provide it). Your records are in `DATA_DIR/couch-outlet.db`;
stop the server and copy that whole folder to back it up.

## Not included yet

- **Card payments.** Checkout reserves the couch and you collect payment in person.
- **Email or text alerts.** Check the admin for new orders and messages.

## Check before launch

- Open `public/pages.js` and replace every `todo(...)` with your real payment, pickup, delivery, refund and
  privacy details. Have the policy pages reviewed by someone qualified.
- The store says customers can see a couch before paying and may decline it, you call to confirm orders,
  you offer delivery, and you buy used couches. Edit `public/index.html` and `public/pages.js` if any of that is not true.

## Tests

```bash
npm test
```
