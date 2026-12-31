# Roost

A family wall calendar for an old iPad: calendar, chores, stars, meals, lists and photos. It's a web app that runs on your own free Cloudflare account, so there's no subscription.

![Roost showing a family's week](dev/guide/edge-wall-week.png)

## What it does

- **Calendar:** day, week, month and schedule views, with each person's events in their own color. It can also show Google, iCloud and Outlook calendars.
- **Chores and stars:** kids tick off chores and save up stars for rewards.
- **Meals and lists:** plan the week, keep recipes and share the shopping list.
- **Photos:** they play when nobody is using the screen. They stay on the iPad and are never uploaded.
- **And more:** weather, a parent lock, a dark screen at night, and it keeps working without Wi-Fi.

Everyone in the family is one of 18 animals. Phones and PCs can open the same Roost.

## Set it up

You need a Windows PC with [Node.js](https://nodejs.org) 22.19 or newer. You can create the free Cloudflare account along the way.

1. On GitHub, choose **Code**, then **Download ZIP**, and unzip it.
2. Double-click `install.cmd`. On a Mac or Linux, run `node install.mjs` instead (not tested yet).
3. Follow the [setup guide](docs/Roost%20setup%20guide.pdf) to put Roost on the iPad.

To update, get the new files and run `install.cmd` again. Your family's data stays.

To remove Roost and all its data, run `npx wrangler delete` in this folder.

## What's in here

| Folder or file | What it is |
|---|---|
| `public` | The app that runs on the iPad, phones and PCs |
| `worker/index.js` | The small server that keeps the devices in step |
| `src/sw.js`, `build.mjs` | Keep the app working without Wi-Fi |
| `docs` | The setup guide |
| `dev` | [Tests and tools](dev/README.md) |
| `THIRD-PARTY.txt` | Licenses of the open-source parts |

## License

[MIT](LICENSE). The parts listed in `THIRD-PARTY.txt` keep their own licenses.
