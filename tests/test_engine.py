# The sound engine: tuning, sitar buzz, sympathetic resonance, stability, muting.
# Renders the real AudioWorklet offline and measures the result.
import numpy as np, pytest
SR = 48000

def render(app, msgs, secs=1.5, channel=0):
    d = app.evaluate(f"async () => (await airStrings.debug.renderOffline({msgs}, {secs})).map(c => Array.from(c))")
    return np.array(d[channel])

def string(inst, f, pan=0, i=1):
    return f'{{type:"string",id:{i},freq:{f},pan:{pan},p:airStrings.instruments.{inst}.engine}}'

def pluck(i=1, vel=0.8):
    return f'{{type:"pluck",id:{i},pos:0.3,vel:{vel}}}'

def pitch(x, f0, start=0.3):
    seg = x[int(SR * start):int(SR * start) + 8192]
    lo, hi = int(SR / (f0 * 1.15)), int(SR / (f0 * 0.87))
    r = np.array([np.dot(seg[:-hi - 2], seg[l:l + len(seg) - hi - 2]) for l in range(lo - 1, hi + 2)])
    k = int(np.argmax(r[1:-1])) + 1; a, b, c = r[k - 1], r[k], r[k + 1]
    return SR / (lo - 1 + k + 0.5 * (a - c) / (a - 2 * b + c))

def rms(x, t0, t1): s = x[int(SR * t0):int(SR * t1)]; return float(np.sqrt(np.mean(s * s)))

@pytest.mark.parametrize("inst", ["harp", "guitar", "bass", "sitar", "kalimba", "koto", "santoor", "banjo", "tanpura"])
@pytest.mark.parametrize("f", [110, 440, 880])
def test_in_tune(app, inst, f):
    x = render(app, f"[{string(inst, f)},{pluck()}]")
    # The banjo dies away fast, so measure it early (its twang has settled by 0.12 s)
    # Each pluck starts from random noise; the banjo, measured early, can read up to ~5 cents off
    assert abs(1200 * np.log2(pitch(x, f, 0.12 if inst == "banjo" else 0.3) / f)) < (6 if inst == "banjo" else 4)  # cents

def test_sitar_keeps_buzzing(app):
    # Share of energy above 2 kHz, 1.5 s into the note: the jawari buzz keeps it high
    def bright(x, t):
        seg = x[int(SR * t):int(SR * t) + 8192] * np.hanning(8192); S = np.abs(np.fft.rfft(seg)) ** 2
        return S[np.fft.rfftfreq(8192, 1 / SR) > 2000].sum() / S.sum()
    sitar = render(app, f"[{string('sitar', 220)},{pluck()}]", 2)
    harp = render(app, f"[{string('harp', 220)},{pluck()}]", 2)
    assert bright(sitar, 1.5) > 10 * bright(harp, 1.5)

def test_unplucked_strings_resonate(app):
    alone = render(app, f"[{string('sitar', 220, -1)},{pluck()}]", 3, channel=1)
    both = render(app, f"[{string('sitar', 220, -1)},{string('sitar', 220, 1, 2)},{pluck()}]", 3, channel=1)
    assert rms(alone, .5, 3) < 1e-4 < rms(both, .5, 3)

def test_many_same_pitch_strings_stay_stable(app):
    many = ",".join(string("sitar", 220, 0, i) for i in range(1, 13))
    x = render(app, f"[{many},{pluck(1, 1)}]", 8)
    assert np.abs(x).max() < 1.0 and rms(x, 6, 8) < rms(x, 2, 4)

def test_mute(app):
    x = render(app, f'[{string("harp", 220)},{pluck()},{{type:"mute",id:1,on:true}}]', 1)
    assert rms(x, .2, .4) < 0.002

def test_output_never_clips(app):
    app.evaluate("""() => { const an = airStrings.debug.analyser(), d = new Float32Array(an.fftSize); window.peak = 0;
        setInterval(() => { an.getFloatTimeDomainData(d); for (const x of d) window.peak = Math.max(window.peak, Math.abs(x)); }, 5); }""")
    for i in range(12):
        app.mouse.move(760, 220 + i * 18); app.mouse.move(1200, 260 + i * 18, steps=4); app.wait_for_timeout(100)
    app.wait_for_timeout(400)
    assert 0.05 < app.evaluate("window.peak") < 0.9


@pytest.mark.parametrize("inst", ["kalimba", "musicbox"])
@pytest.mark.parametrize("f", [220, 440, 880])
def test_tines_in_tune(app, inst, f):
    # Tines have overtones that aren't whole-number multiples, which fools autocorrelation,
    # so measure the fundamental's spectral peak directly
    x = render(app, f"[{string(inst, f)},{pluck()}]")[int(SR * .2):int(SR * .2) + 32768]
    X = np.abs(np.fft.rfft(x * np.hanning(len(x)), 4 * len(x))); fr = np.fft.rfftfreq(4 * len(x), 1 / SR)
    band = (fr > f * 0.9) & (fr < f * 1.1)
    assert abs(1200 * np.log2(fr[band][np.argmax(X[band])] / f)) < 4


def test_instruments_sound_different(app):
    # Regression guard: each pair of instruments must differ clearly on at least one
    # of register, brightness, ring time, shimmer or buzz, measured through the body filters.
    def fingerprint(inst):
        octv = app.evaluate(f"airStrings.instruments.{inst}.octave")
        d = app.evaluate(f'async () => Array.from((await airStrings.debug.renderOffline([{{type:"string",id:1,freq:{220 * octv},pan:0,p:airStrings.instruments.{inst}.engine}},{{type:"pluck",id:1,pos:0.3,vel:0.8}}], 4, 48000, true))[0])')
        x = np.array(d); n = len(x) // 480; e = np.sqrt(np.mean(x[:n * 480].reshape(n, 480) ** 2, axis=1))
        db = 20 * np.log10(e / e.max() + 1e-9); after = np.where(db[e.argmax():] < -30)[0]
        ring = (after[0] if len(after) else n) * 0.01
        seg = x[2400:2400 + 16384] * np.hanning(16384); S = np.abs(np.fft.rfft(seg)) ** 2; fr = np.fft.rfftfreq(16384, 1 / SR)
        bright = (S * fr).sum() / S.sum()
        late = x[SR:SR + 8192] * np.hanning(8192); Lp = np.abs(np.fft.rfft(late)) ** 2; lf = np.fft.rfftfreq(8192, 1 / SR)
        mid = np.log(e[30:150] + 1e-9); shimmer = np.std(mid - np.polyval(np.polyfit(np.arange(120), mid, 2), np.arange(120)))
        return np.array([np.log2(octv), np.log2(bright), np.log2(ring), shimmer * 10, Lp[lf > 2500].sum() / Lp.sum() * 200])
    names = ["harp", "guitar", "bass", "sitar", "kalimba", "koto", "santoor", "banjo", "tanpura", "musicbox"]
    fp = {k: fingerprint(k) for k in names}
    for i, a in enumerate(names):
        for b in names[i + 1:]:
            assert np.abs(fp[a] - fp[b]).max() > 0.5, f"{a} and {b} sound too alike"


def test_pairs_people_found_alike_now_differ(app):
    # Harp/guitar and kalimba/music box were reported as sounding alike. Compare their
    # overall spectral shape over time (mel bands, loudness removed) on the same note.
    def mel_fb(n_fft=2048, n_mels=40):
        mel = lambda f: 2595 * np.log10(1 + f / 700); imel = lambda m: 700 * (10 ** (m / 2595) - 1)
        pts = imel(np.linspace(mel(60), mel(12000), n_mels + 2)); bins = np.floor((n_fft + 1) * pts / SR).astype(int)
        fb = np.zeros((n_mels, n_fft // 2 + 1))
        for i in range(n_mels):
            a, b, c = bins[i], bins[i + 1], bins[i + 2]
            fb[i, a:b] = np.linspace(0, 1, b - a, endpoint=False); fb[i, b:c] = np.linspace(1, 0, c - b, endpoint=False)
        return fb
    FB = mel_fb()
    def shape(inst):
        d = app.evaluate(f'async () => Array.from((await airStrings.debug.renderOffline([{{type:"string",id:1,freq:440,pan:0,p:airStrings.instruments.{inst}.engine}},{{type:"pluck",id:1,pos:0.3,vel:0.8}}], 1.5, 48000, true))[0])')
        x = np.array(d)
        M = np.array([np.log(FB @ (np.abs(np.fft.rfft(x[i:i + 2048] * np.hanning(2048))) ** 2) + 1e-9) for i in range(0, int(SR * 1.2), 1024)])
        return np.maximum(M - M.max(), -60).flatten()
    dist = lambda a, b: float(np.sqrt(np.mean((shape(a) - shape(b)) ** 2)))
    assert dist("harp", "guitar") > 4.5
    assert dist("kalimba", "musicbox") > 6
