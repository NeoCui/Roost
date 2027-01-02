# Tests and tools

The tests open Roost in Edge and in WebKit 15.4, which is close to the Safari on an iPad mini 4. They use a private server on your PC and never touch your own Roost.

## Run the tests

You need Windows, Microsoft Edge, Node.js 22.19 or newer, and Python with Pillow (`python -m pip install pillow`).

In Command Prompt, from the main folder:

```
npm ci
cd dev
npm ci
npx playwright install webkit
npm test
```

That takes about 20 minutes. To run a single test, use `node run.js t17.js`. Tests joined by `+` share a family, so `t3.js` needs `node run.js "t1.js+t2.js+t3.js"`.

| Test | What it checks |
|---|---|
| `t1.js` | Starting a family on a PC and joining on an iPad |
| `t2.js` | Events, chores, rewards, to-dos, groceries and syncing |
| `t3.js` | Weather, connected calendars, photos, the parent lock and the resting screen |
| `t4.js`, `t9.js` | Screen pictures, fitting the event form and sharing events in Day view |
| `t5.js` | Working without internet |
| `t6.js` | What the server accepts, the calendar link for phones, and guessing the family code |
| `t8.js` | Changing events, chores, people and settings, and a lost phone |
| `t10.js`, `t12.js`, `t13.js`, `t16.js` | Updates, including one that is interrupted halfway |
| `t11.js`, `zip-check.js` | Finding a town by name or ZIP code |
| `t14.js` | The animals |
| `t15.js` | Photo transitions and the weather button |
| `t17.js` | The week with a row for each hour |
| `t18.js` | Suggested places for an event |
| `t19.js` | Photos stay on the device |
| `t20.js` | Moving photos off servers that were set up before December 30, 2026 |
| `t21.js` | Daily cleanup, old devices, cookie renewal, automatic rejoining, and getting back in when every chosen device is lost |
| `t22.js` | Events past midnight, far away, or of someone who was removed |
| `t23.js` | US and China holidays, China's days off and the second clock |
| `t24.js` | Choosing which devices can open Roost |
| `stress.js` | Many changes at once, and reloading just after adding an item |

`t11.js` and `t18.js` ask the real town and map services. `zip-check.js` downloads the GeoNames list the first time. These checks need internet.

## Every November

China announces its days off for the next year on [www.gov.cn](https://www.gov.cn). Add a line for them to `CHINA_OFF` in `public/holidays.js`. Without it, Roost still shows the holidays themselves, just not the days around them.

## Tools

| File | What it does |
|---|---|
| `demo.js` | Takes the pictures for the setup guide: `node run.js demo.js` |
| `guide.html`, `fit.js` | The setup guide, and a check that every page fits. Print it from Edge to make the PDF |
| `clay.js`, `animals-make.py` | Model the animals and turn them into the app's pictures |
| `icon-make.py` | Draws the app icon |
| `make-zips.js` | Rebuilds the ZIP code list in `public/zips.txt` |
| `galaxy.webp`, `night-make.py` | The galaxy for the night, made for Roost with an AI image generator, and the script that turns it into the pictures in `public/night` |
| `watch-live.js`, `live-check.js` | After an update, compare your own Roost with these files |
