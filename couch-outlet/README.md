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
2. **Products:** add couches with photos. **Inventory** edits stock and cost, and lists couches still to be picked up.
3. **Overview:** open a new order and set its status to Completed once the customer has paid. Only then does it count as profit.
4. **Sales:** record couches sold in person or on Marketplace, or change a sale price.
5. **Sales breakdown** (tap Sales on Overview): revenue, expenses and profit; add gas, storage and ads there.
6. **Offers:** customers' offers from the store; answer by text.
7. **Profit:** split between the two names in Settings, by whose couch it was.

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
