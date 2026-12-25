# Demo timing

Measured on the working tree on Sunday 6 December 2026, 18:10 IST. The page was built with `npm run build` and served to headless Chromium by request interception under a fake origin (no server, no network, no throttling), so download time is not in these numbers. Fonts, WebAssembly and game files are all served from the same origin.

## Two kinds of time, kept apart

- **Machine time** is measured: the page's own clock or the elapsed time of each action until the next screen is on display.
- **Reading time is an assumption, not a measurement:** 2 s for a headline, 3 s for a quote or a result line, 1 s per hint on the first two hints and 0.5 s on the last, 3 s for a story and question, 2 s for a verdict, 3 s for the reveal. A person may read faster or slower.
- The "sum" columns add the two and are only as good as the assumption.

## Method

1. Each repetition uses a new browser context, so local storage is empty and the first screen is the cold open. Three repetitions per viewport: 1440x900 and 390x844 (touch and mobile emulation).
2. **Short demo.** (a) Navigation to a readable first screen: the headline is fully inside the viewport, all 5 console tiles are in the DOM with digits, and the agent's quote is present. (b) The Run button is pressed as soon as it can be clicked; machine time is from the click until the line under the count is fully inside the viewport (the page scrolls itself first on a phone), and again until the screen's entry animation has finished.
3. **Long demo.** From the first screen: click Cases in the navigation, click case 2 in the list, show hint 1, 2 and 3, load and run the last hint, submit the conversation ids shown in the first column of the result, open the reveal. Machine time is the sum of the waits for each next screen to be on display. Every submission was accepted (6 of 6 long demos).
4. Console errors in all 12 loads: 0. Requests to other origins: 0.

## Short demo

| Viewport | (a) first screen readable, ms | (b) click to line in view, ms | (b) click to animation finished, ms | Machine time to the line, from navigation, ms | Assumed reading time, s | Sum, s |
|---|---|---|---|---|---|---|
| desktop | 148.4 / 102.8 / 230.1  (median 148.4) | 136.7 / 162.8 / 163.4  (median 162.8) | 1569.7 / 1587.3 / 1596.5  (median 1587.3) | 349 | 8 (2 headline, 3 quote, 3 result line) | 8.3 |
| phone | 104.4 / 97.1 / 137.6  (median 104.4) | 47.9 / 78.5 / 63.6  (median 63.6) | 1579.9 / 1612.8 / 1597.6  (median 1597.6) | 222 | 8 | 8.2 |

Each cell lists the three repetitions and their median. The sum uses the median machine time to the line plus the assumed reading time. Machine time is well under a second in both viewports; the reading time is most of the 8 seconds.

## Long demo (machine time per step, milliseconds)

| Step | desktop | phone |
|---|---|---|
| First screen ready | 114 / 1260 / 115  (median 115) | 111 / 112 / 118  (median 112) |
| Cases link to case list | 57 / 85 / 63  (median 63) | 52 / 50 / 62  (median 52) |
| Click case 2 to case view | 107 / 245 / 70  (median 107) | 71 / 105 / 71  (median 71) |
| Hint 1 | 32 / 32 / 40  (median 32) | 40 / 43 / 41  (median 41) |
| Hint 2 | 32 / 33 / 33  (median 33) | 34 / 34 / 35  (median 34) |
| Hint 3 | 35 / 54 / 33  (median 35) | 33 / 32 / 30  (median 32) |
| Load and run hint 3, result rows shown | 63 / 56 / 60  (median 60) | 60 / 60 / 61  (median 60) |
| Submit the answer, verdict shown | 57 / 28 / 31  (median 31) | 28 / 42 / 29  (median 29) |
| Open the reveal | 50 / 53 / 52  (median 52) | 55 / 54 / 55  (median 55) |
| **Machine time, total** | 548 / 1846 / 499  (median 548) | 484 / 531 / 502  (median 502) |
| **Assumed reading time, s** | 15.5 | 15.5 |
| **Sum, s** | 16.0 | 16.0 |

The assumed reading time is 2 s on the first screen, 3 s on story and question, 1 s, 1 s and 0.5 s on the hints, 3 s on the result, 2 s on the verdict and 3 s on the reveal, 15.5 s in all. The machine steps are small because each is a local screen change.

## What the numbers do and do not say

- On this machine the argument (the agent said 50, the log holds 43) is on screen in well under a second after the page is requested, and the whole short demo fits in about 8 seconds at the stated reading pace. The aim set for this project was that the first argument is on screen within 30 seconds of opening the page; on this machine that leaves a large margin.
- A real host adds download time for the WebAssembly file (about 340 kB compressed) and the script (about 140 kB compressed). Not measured here.
- On a phone the Run button is below the first screen, so a person scrolls once before pressing it. The script's click scrolled automatically; a person's scroll would add roughly a second, which is not in these numbers.
- The readable moment is judged by layout and text, not by web font completion.
- A reload after one Run shows the case list, not the first screen, because progress is kept in local storage; each repetition used a new context for that reason.
