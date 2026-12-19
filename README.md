# Restaurant Till

A till for a restaurant: take table and counter orders, send them course by course to kitchen and bar screens, check out with split bills and several payment methods, count the drawer and close the day. Guests read the menu and request a table on public pages.

Inspired by https://clyosystems.com

Built with [oss.new](https://oss.new) for [EveryApp](https://github.com/every-app/every-app).

## Features

- Admins keep the menu: categories, prices, VAT, station, course, and a sold-out switch.
- Staff open orders on tables or at the counter, edit lines, move tables, hold orders and send courses.
- Kitchen and bar screens show sent dishes live, flag late ones and mark them ready.
- Checkout takes discounts, offered items, split bills and mixed payments, and issues numbered, hash-chained tickets with refunds by credit ticket.
- Register sessions record float, cash in and out, X readings and a counted close; admins close the day with a Z.
- Reports show revenue, tickets, covers, hours, days, methods, categories, top items, VAT and the previous period, with CSV export.
- A public menu page with a printable QR code.
- A public booking form checked against opening hours, party size and slot capacity, with confirm, decline, cancel and seat.

Left out: accounts and sign-in, which your Gateway handles; card terminals, printers and cash drawers; offline and native apps; fiscal certification; guest ordering and payment; stock, loyalty and customer files; integrations; multi-site.

## Setup

```sh
pnpm install
pnpm dev                 # run locally behind a local Gateway
pnpm test                # unit tests
pnpm run deploy          # deploy to your Gateway
```

The app needs no secrets or settings. After the first deploy an admin opens Settings to name the restaurant, set its time zone and currency, booking rules and opening hours, and add rooms and tables. Members of your organization can use every staff page; owners and admins also edit the menu and settings, void orders, refund tickets and close the day.

The checks in `checks/` run against a packaged release with the oss.new runtime.

## Limitations

- Payments are recorded, not taken: card and voucher payments happen on your own terminal.
- Receipts print through the browser's print dialog.
- Tickets are numbered and hash-chained but carry no fiscal certification.
- One install serves one restaurant.
