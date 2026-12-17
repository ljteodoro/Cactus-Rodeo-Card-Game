"""Render two original, looping Western instrumentals. Requires numpy and ffmpeg."""
from pathlib import Path
import subprocess, tempfile, wave
import numpy as np

RATE = 24000
ROOT = Path(__file__).resolve().parents[1] / 'src' / 'assets'
CHORDS = [[45,52,57,60,64],[41,48,53,57,60],[38,45,50,53,57],[40,47,52,56,59]] * 2
LEADS = [[69,72,76,72],[69,67,65,64],[65,69,74,72],[71,68,64,68],
         [69,72,76,79],[77,76,72,69],[69,74,72,69],[68,71,76,71]]

def render(track, bpm, lead):
    beat=60/bpm
    rng=np.random.default_rng(44 if lead else 48)
    out=np.zeros(round(32*beat*RATE))
    def add(t,y):
        indices=(np.arange(len(y))+round(t*RATE))%len(out)
        np.add.at(out,indices,y)
    def tone(t,n,gain,life,bass=False):
        x=np.arange(round(life*RATE))/RATE
        f=440*2**((n-69)/12)
        color=[1,.46,.26,.13,.07] if not bass else [1,.25,.11]
        y=sum(a*np.sin(2*np.pi*f*(i+1)*(1+.00036*i)*x)*np.exp(-x*(2.6+2.1*i)) for i,a in enumerate(color))
        edge=np.minimum(1,x/.008)*np.minimum(1,(life-x)/.034)
        add(t,gain*edge*y)
    def brush(t,gain):
        x=np.arange(2300)/RATE
        noise=rng.normal(0,1,len(x))
        y=np.diff(np.r_[noise[0],noise])
        add(t,gain*y*np.minimum(1,x/.004)*np.exp(-x*50))
    for bar,chord in enumerate(CHORDS):
        start=bar*4*beat
        for step in [0,2]:
            tone(start+step*beat,chord[step//2],.096 if lead else .088,1.3,True)
        for step in [1,3]:
            for j,n in enumerate(chord[2:]):
                tone(start+step*beat+j*.012,n,.036 if lead else .026,.73)
            brush(start+step*beat,.018 if lead else .012)
        for j,n in enumerate(LEADS[bar]):
            if lead or j in (1,3):
                at=start+[.55,1.55,2.33,3.5][j]*beat
                tone(at,n,.071 if lead else .031,.85)
                tone(at+.15,n,.011 if lead else .007,.62)
        if bar in (3,7):tone(start+3.78*beat,52,.032,.45,True)
    out += .055*np.roll(out,round(.11*RATE))
    out *= min(1,.57/max(np.max(np.abs(out)),.001))
    with tempfile.TemporaryDirectory() as d:
        path=str(Path(d)/'score.wav')
        with wave.open(path,'wb') as f:
            f.setnchannels(1);f.setsampwidth(2);f.setframerate(RATE)
            f.writeframes((out*32767).astype('<i2').tobytes())
        subprocess.run(['ffmpeg','-loglevel','error','-y','-i',path,'-c:a','libmp3lame','-b:a','40k',str(ROOT/(track+'.mp3'))],check=True)

render('saloon-lobby',102,True)
render('saloon-table',88,False)
