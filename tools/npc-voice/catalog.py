"""Publish only existing assets, with transparent per-voice capability flags."""
import argparse, hashlib, json, wave
from pathlib import Path
import numpy as np
from scipy.signal import resample_poly
ROOT=Path(__file__).resolve().parents[2]
MODELS={
 'design':{'id':'mlx-community/Qwen3-TTS-12Hz-1.7B-VoiceDesign-4bit','revision':'5c390979e4b93af5f2932f90742ca99c7dd04687','license':'Apache-2.0'},
 'base':{'id':'mlx-community/Qwen3-TTS-12Hz-0.6B-Base-4bit','revision':'0d6bb6fe33f92d47a507e23b9148940e8366ab5b','license':'Apache-2.0'},
}
def periodicity(audio,sr):
 x=resample_poly(np.asarray(audio,dtype=float),1,3);rate=sr//3;values=[]
 for at in range(0,len(x)-400,160):
  a=x[at:at+400].copy();a-=a.mean()
  if np.sqrt(np.mean(a*a))<.005:continue
  c=np.correlate(a,a,'full')[399:];values.append(float(np.max(c[int(rate/450):int(rate/65)])/max(c[0],1e-9)))
 return float(np.mean(np.asarray(values)>.5)) if values else 1.
def write_catalog(work):
 spec=json.loads((Path(__file__).parent/'spec.json').read_text());entries=[]
 for v in spec['voices']:
  clips={}
  for line,meta in spec['lines'].items():
   dst=ROOT/'public/audio/npcs'/v['id']/f'{line}.m4a';wav=work/v['id']/f'{line}.wav'
   if not dst.exists() or not wav.exists():continue
   with wave.open(str(wav)) as f:sr=f.getframerate();audio=np.frombuffer(f.readframes(f.getnframes()),'<i2').astype(float)/32768
   if len(audio)/sr>=12:continue
   score=periodicity(audio,sr) if meta['mode']=='whisper' else None
   if score is not None and score>=.4:continue
   clips[line]={'file':f"audio/npcs/{v['id']}/{line}.m4a",'sha256':hashlib.sha256(dst.read_bytes()).hexdigest(),'bytes':dst.stat().st_size,'duration':round(len(audio)/sr,3),'voicedFraction':round(score,4) if score is not None else None}
  if all(line in clips for line,m in spec['lines'].items() if m['mode']=='normal'):
   entries.append({**v,'whisperSupported':'whisper-hello' in clips,'whisperIdentityVerified':False,'clips':clips})
 manifest={'version':1,'language':'ko','engine':'Qwen3-TTS local offline authoring','models':MODELS,'ageVerification':'Target age and timbre are prompted, not verified human age. Listening review is required.','whisperVerification':'Only acoustic-check-passing whispered files are enabled. Not all demographics support whispering; no ordinary-voice fallback. Speaker continuity and listening quality are not guaranteed.','voices':entries,'lines':spec['lines']}
 out=ROOT/'public/audio/npcs/catalog.json';out.write_text(json.dumps(manifest,ensure_ascii=False,indent=2)+'\n')
 print(json.dumps({'voices':len(entries),'whisperVoices':sum(v['whisperSupported'] for v in entries),'files':sum(len(v['clips']) for v in entries),'bytes':sum(c['bytes'] for v in entries for c in v['clips'].values())}),flush=True)
if __name__=='__main__':
 p=argparse.ArgumentParser();p.add_argument('--work',type=Path,required=True);write_catalog(p.parse_args().work)
