# Roost

A family wall calendar for an old iPad: calendar, chores, stars, to-dos, groceries and photos. It's a web app that runs on your own free Cloudflare account, so there's no subscription.

![Roost showing a family's week](dev/guide/wall-week.png)

## What it does

- **Calendar:** day, week, month and schedule views, with each person's events in their own color. It can also show Google, iCloud and Outlook calendars.
- **Chores and stars:** kids tick off chores and save up stars for rewards.
- **To-Dos and groceries:** shared lists that everyone can add to and tick off.
- **US and China:** the holidays of both countries, and what time it is in China. You can turn each of them off.
- **Photos:** they play when nobody is using the screen. They stay on the iPad and are never uploaded.
- **Only your devices:** choose which devices can open your Roost. Every other one is turned away, even with the family code.
- **And more:** weather, a parent lock, a dim galaxy and clock at night, and it keeps working without Wi-Fi.

Everyone in the family is one of 18 animals. Phones and PCs can open the same Roost.

## Set it up

You need a Windows PC, [Node.js](https://nodejs.org) 22.19 or newer, and a [free Cloudflare account](https://dash.cloudflare.com/sign-up). Make the account first, and confirm the email they send.

1. On GitHub, choose **Code**, then **Download ZIP**, and unzip it.
2. Open the unzipped folder and double-click `install.cmd`. If Windows says it protected your PC, choose **More info**, then **Run anyway**. On a Mac or Linux, run `node install.mjs` instead (not tested yet).
3. Follow the [setup guide](docs/Roost%20setup%20guide.pdf) to put Roost on the iPad.

To update, get the new files and run `install.cmd` again. Your family's data stays.

If you only let in certain devices and lose all of them, open this folder, type `cmd` in the address bar, press Enter and run `npx wrangler deploy --var LET_IN:1`. Join with your family code, then run `install.cmd` to keep other devices out again.

To remove Roost, first choose **Remove Roost from this device** in Settings on each device. Then open this folder, type `cmd` in the address bar, press Enter and run `npx wrangler delete`. That also deletes everything stored online, and it can't be undone.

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
