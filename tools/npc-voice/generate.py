"""Offline Korean NPC speech. 'Whisper' is a private-call feature name;
all lines use the same normal conversational speaker reference.
"""
import argparse,gc,json,subprocess,time,wave
from pathlib import Path
import numpy as np
import mlx.core as mx
import imageio_ffmpeg
from mlx_audio.tts.utils import load_model
from catalog import ROOT,write_catalog
SPEC=json.loads((Path(__file__).parent/'spec.json').read_text())
def wav_write(path,audio,sr):
 audio=np.asarray(audio,dtype=np.float32).flatten()
 if not np.isfinite(audio).all() or len(audio)<sr*.3 or len(audio)>=sr*12 or np.sqrt(np.mean(audio**2))<.001:raise ValueError(f'Invalid generated audio: {path}')
 path.parent.mkdir(parents=True,exist_ok=True)
 audio*=min(1.,.96/max(float(np.max(np.abs(audio))),.001))
 with wave.open(str(path),'wb') as f:f.setnchannels(1);f.setsampwidth(2);f.setframerate(sr);f.writeframes((audio*32767).astype('<i2').tobytes())
 return len(audio)/sr

def synth(model,text,seed,**kwargs):
 mx.random.seed(seed);parts=list(model.generate(text=text,lang_code='Korean',max_tokens=160,temperature=.7,top_p=.9,verbose=False,**kwargs))
 return np.concatenate([np.asarray(p.audio) for p in parts]),parts[0].sample_rate

def main():
 p=argparse.ArgumentParser();p.add_argument('--models',type=Path,required=True);p.add_argument('--work',type=Path,required=True);p.add_argument('--phase',choices=['design','clips','all'],default='all');p.add_argument('--limit',type=int);p.add_argument('--lines',nargs='+');p.add_argument('--force',action='store_true');a=p.parse_args()
 voices=SPEC['voices'][:a.limit] if a.limit else SPEC['voices'];start=time.time()
 if a.phase in ['design','all']:
  model=load_model(a.models/'design')
  for v in voices:
   out=a.work/v['id']/'normal.wav'
   if out.exists():continue
   style=v['description']+' Speak clearly at a comfortable normal conversational volume, like a friendly phone call. No whispering or ASMR.'
   for attempt in range(3):
    audio,sr=synth(model,SPEC['referenceText'],v['seed']+attempt*13,instruct=style)
    try:duration=wav_write(out,audio,sr);break
    except ValueError:
     if attempt==2:raise
   print(json.dumps({'reference':v['id'],'duration':duration,'elapsed':time.time()-start}),flush=True)
  del model;gc.collect();mx.clear_cache()
 if a.phase in ['clips','all']:
  model=load_model(a.models/'base')
  for v in voices:
   for i,(line,meta) in enumerate(SPEC['lines'].items()):
    if a.lines and line not in a.lines:continue
    dst=ROOT/'public/audio/npcs'/v['id']/f'{line}.m4a'
    if dst.exists() and not a.force:continue
    src=a.work/v['id']/f'{line}.wav'
    for attempt in range(3):
     audio,sr=synth(model,meta['text'],v['seed']+i+attempt*13,ref_audio=str(a.work/v['id']/'normal.wav'),ref_text=SPEC['referenceText'])
     try:duration=wav_write(src,audio,sr);break
     except ValueError:
      if attempt==2:raise
    dst.parent.mkdir(parents=True,exist_ok=True)
    subprocess.run([imageio_ffmpeg.get_ffmpeg_exe(),'-nostdin','-v','error','-y','-i',str(src),'-ac','1','-af','loudnorm=I=-23:LRA=7:TP=-2','-ar','24000','-c:a','aac','-b:a','48k','-movflags','+faststart',str(dst)],check=True)
    print(json.dumps({'voice':v['id'],'line':line,'duration':duration,'bytes':dst.stat().st_size,'elapsed':time.time()-start}),flush=True)
  del model;gc.collect();mx.clear_cache()
 write_catalog(a.work)
if __name__=='__main__':main()
