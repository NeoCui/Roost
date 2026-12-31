# Tests and tools

The tests open Roost in Edge and in WebKit 15.4, which is close to the Safari on an iPad mini 4. They use a private server on your PC and never touch your own Roost.

## Run the tests

You need Windows, Microsoft Edge, Node.js 22.19 or newer, and Python with Pillow (`python -m pip install pillow`).

```
npm ci
cd dev
npm ci
npx playwright install webkit
npm test
```

That takes about 15 minutes. To run a single test, use `node run.js t17.js`. Tests joined by `+` share a family, so `t3.js` needs `node run.js "t1.js+t2.js+t3.js"`.

| Test | What it checks |
|---|---|
| `t1.js` | Starting a family on a PC and joining on an iPad |
| `t2.js` | Events, chores, rewards, meals, lists and syncing |
| `t3.js` | Weather, connected calendars, photos, the parent lock and the resting screen |
| `t4.js`, `t9.js` | Pictures of every screen, for looking at |
| `t5.js` | Working without internet |
| `t6.js` | What the server accepts, calendar links and guessing the family code |
| `t8.js` | Changing events, chores, people and settings, and a lost phone |
| `t10.js`, `t12.js`, `t13.js`, `t16.js` | Updates, including one that is interrupted halfway |
| `t11.js`, `zip-check.js` | Finding a town by name or ZIP code |
| `t14.js` | The animals |
| `t15.js` | Photo transitions and the weather button |
| `t17.js` | The week with a row for each hour |
| `t18.js` | Suggested places for an event |
| `t19.js` | Photos stay on the device |
| `t20.js` | Moving photos off servers that were set up before December 30, 2026 |
| `stress.js` | Many changes at once |

`t11.js` and `t18.js` also ask the real town and map services, so they need internet.

## Tools

| File | What it does |
|---|---|
| `demo.js` | Takes the pictures for the setup guide: `node run.js demo.js` |
| `guide.html`, `fit.js` | The setup guide, and a check that every page fits. Print it from Edge to make the PDF |
| `clay.js`, `animals-make.py` | Model the animals and turn them into the app's pictures |
| `icon-make.py` | Draws the app icon |
| `make-zips.js` | Rebuilds the ZIP code list in `public/zips.txt` |
| `watch-live.js`, `live-check.js` | After an update, compare your own Roost with these files |
