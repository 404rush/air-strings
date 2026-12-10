# Study plan: gesture design for a mid-air string instrument

A plan for a small user study using Air Strings' built-in study mode. It is written to take to a supervisor and adapt, not as a finished protocol.

## Question

When people pluck virtual strings in mid-air with webcam hand tracking, do two design choices make playing faster and more accurate?

1. **Which fingers play:** only the index fingertip, or every fingertip.
2. **Fingertip prediction:** off, or extrapolating each fingertip 16 ms ahead to offset camera delay.

## Hypotheses

- **H1.** Letting all fingertips play shortens reaction time, because the nearest finger can reach the string.
- **H2.** All fingertips lowers accuracy, because neighbouring strings get hit by accident more often.
- **H3.** Prediction shortens reaction time without lowering accuracy.
- **H4.** The two factors interact: prediction helps more when only the index finger plays.

## Design

- **Within subjects, 2 x 2:** fingers (index / all) x prediction (off / on). Every participant plays all four conditions.
- **Order:** a balanced Latin square, picked automatically from the participant number, so every block order appears equally often across each group of four participants.
- **Trials:** 20 per block (adjustable), 80 per participant, plus one practice block that isn't analysed.
- **Task:** five widely spaced strings. After a random 0.8 to 1.6 s wait, one lights up; the participant plucks it as fast as they accurately can. No response within 4 s counts as a miss.

## Participants

- 16 to 24 adults, in multiples of 4 so the order balancing is complete.
- No musical experience needed. Record whether they play a string instrument, as a possible covariate.
- Exclude anyone who can't comfortably hold both hands up for a few minutes.

## Ethics and data

- Check whether your department or university needs ethics approval for a minimal-risk study, and get it first if so.
- Written consent covering: what they'll do, that it takes about 15 minutes, that they can stop any time, and what is recorded.
- **No video or images are recorded.** Hand tracking runs in the browser, and the study saves only a CSV of trial results under a participant number. Keep the list linking numbers to names separately, or don't keep one.

## Setup

- One laptop and webcam for every participant, the same room and lighting, about an arm's length from the camera.
- Chrome, full screen (the button in the dock). Note the browser version and laptop model.
- Open the performance panel (`` ` ``) once before the session and note the "hand to sound" estimate.

## Procedure (about 15 minutes)

1. Consent and a short background form: age range, handedness, instrument experience.
2. Pinch calibration (`K`) so pinches work reliably for their hand.
3. Practice: two minutes of free play, then one study block that isn't analysed.
4. Setup (`P`) > Research: study mode. Enter the participant number and press **Start study**.
5. Four blocks with a short pause between them. Read the on-screen block description aloud.
6. After each block, two quick ratings from 1 to 7: "It responded when I expected" and "I hit strings I didn't mean to".
7. At the end press **Download CSV** and save it as `air-strings-study-p<number>.csv`.

## What gets recorded

The CSV has one row per trial:

| Column | Meaning |
| --- | --- |
| `participant`, `block`, `condition`, `fingers`, `prediction_ms` | Who and which condition |
| `trial`, `target_note`, `target_index` | Which string lit up |
| `hit_note`, `hit_index`, `correct` | Which string was plucked, and whether it was the right one |
| `reaction_ms` | Time from the string lighting up to the pluck |
| `est_latency_ms` | Estimated hand-to-sound delay at that moment |
| `velocity`, `input`, `time` | Pluck strength, hand or mouse, timestamp |

## Analysis

1. Combine all CSVs. Drop the practice block. Mark reaction times under 150 ms (anticipations) or more than 3 SD above that participant's mean as outliers, and report how many.
2. **Reaction time** (correct trials only): a linear mixed model with fingers, prediction and their interaction as fixed effects and a random intercept per participant. A 2 x 2 repeated-measures ANOVA on per-participant means is a simpler alternative.
3. **Accuracy:** a logistic mixed model on `correct` with the same structure.
4. Report effect sizes and confidence intervals, not only p-values. Plot per-participant lines across conditions.

Needs `pip install pandas statsmodels`.

```python
import glob, pandas as pd, statsmodels.formula.api as smf

df = pd.concat(pd.read_csv(f) for f in glob.glob("air-strings-study-p*.csv"))
ok = df[(df.correct == 1) & (df.reaction_ms >= 150)]
rt = smf.mixedlm("reaction_ms ~ C(fingers) * C(prediction_ms)", ok, groups=ok["participant"]).fit()
print(rt.summary())
print(df.groupby(["fingers", "prediction_ms"]).correct.mean())
```

## Threats to validity, and what helps

- **Learning over the session:** the practice block and the balanced order.
- **Lighting and camera differences:** one setup for everyone, and record the latency estimate.
- **Fatigue:** short blocks and pauses; arm position is noted on the form.
- **Prediction overshooting on fast moves:** check whether errors cluster on high-velocity plucks.

## Possible extensions

- Vary the prediction amount (0, 8, 16, 32 ms) to find the best value instead of on/off.
- Compare webcam tracking against mouse plucking as a baseline (the `input` column is already recorded).
- Repeat on phones, where cameras and processing are slower.
