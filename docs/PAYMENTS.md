# Payments as they happen

What the user wants: pay by card, and at once see how much was spent and how much is left. If something is refunded, see that too.

## Why it works this way

No German bank lets an app or a website read an account without a licence (see [BANKING.md](BANKING.md)), and Apple's FinanceKit, which shows apps the Wallet's transactions, is limited to the US and the UK. But the phone itself knows about each payment, and Apple's Shortcuts app may pass that on. So Verdiento gets the payment from the user's own phone, not from the bank.

| What happens | How Verdiento hears about it |
|---|---|
| Apple Pay in a shop | A **Wallet** automation in Shortcuts runs the action **Add a payment** with amount and merchant |
| Online payment, plastic card, refund, money arriving | The bank's app sends a notification. From iOS 27, a **Notification** automation in Shortcuts can run the action **Add a bank notification** with title and text |
| Any bank, any phone, any browser | Reading a statement file. It corrects everything the phone missed |
| iPhone, only the website | The Wallet automation opens the link `…#pay=amount\|merchant`. Because any website could open such a link, the payment is only filled in; the user confirms it with a tap |

## What happens to a payment

1. `readTap` or `readNotice` in `calc.js` finds amount, shop and whether it is a refund. Declined payments, TAN messages and advertising are left alone.
2. The same payment told twice (Apple Pay **and** the bank) counts once: same amount within ten minutes by another way.
3. A refund looks for its purchase: same shop, at least the same amount, not older than half a year. It then lowers that category instead of counting as income.
4. The balance is worked out: last known balance, plus and minus everything since, plus pay that must have arrived, minus regular payments due. The app says "about" whenever something is assumed.
5. A statement makes it exact again. Payments the phone noted but the bank never booked are offered for deletion (usually they were declined).

On the iPhone all this also works while Verdiento is closed: `ios/App/App/Payments.swift` keeps the payment in a protected file and sends the notification itself. The app takes over the payment the next time it is opened and empties the file. After signing out nothing is noted any more.

## Privacy

- Card number, bank sign-in and account number never reach Verdiento. Nothing is sent to a server.
- Notifications say only "A payment was added." until the user turns on names and amounts. The amount left is not handed to the phone's part while a money password is set or amounts are hidden.

## What still needs a real iPhone

The two actions are built and compiled on a Mac by [ios.yml](../.github/workflows/ios.yml), but the automations themselves can only be tried on a real iPhone with a real card. Reports say the Wallet automation sometimes passes an empty merchant; the payment is then added without a name. Android has no such automation from the system, so there the statement file is the way.
