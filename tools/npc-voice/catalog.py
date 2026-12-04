"""Publish only existing assets, with transparent per-voice capability flags."""
import argparse, hashlib, json, wave
from pathlib import Path
import numpy as np
ROOT=Path(__file__).resolve().parents[2]
MODELS={
 'design':{'id':'mlx-community/Qwen3-TTS-12Hz-1.7B-VoiceDesign-4bit','revision':'5c390979e4b93af5f2932f90742ca99c7dd04687','license':'Apache-2.0'},
 'base':{'id':'mlx-community/Qwen3-TTS-12Hz-0.6B-Base-4bit','revision':'0d6bb6fe33f92d47a507e23b9148940e8366ab5b','license':'Apache-2.0'},
}
def write_catalog(work):
 spec=json.loads((Path(__file__).parent/'spec.json').read_text());entries=[]
 for v in spec['voices']:
  clips={}
  for line,meta in spec['lines'].items():
   dst=ROOT/'public/audio/npcs'/v['id']/f'{line}.m4a';wav=work/v['id']/f'{line}.wav'
   if not dst.exists() or not wav.exists():continue
   with wave.open(str(wav)) as f:sr=f.getframerate();audio=np.frombuffer(f.readframes(f.getnframes()),'<i2').astype(float)/32768
   if len(audio)/sr>=12:continue
   clips[line]={'file':f"audio/npcs/{v['id']}/{line}.m4a",'sha256':hashlib.sha256(dst.read_bytes()).hexdigest(),'bytes':dst.stat().st_size,'duration':round(len(audio)/sr,3)}
  if all(line in clips for line,m in spec['lines'].items() if m['mode']=='normal'):
   entries.append({**v,'privateConversationSupported':all(k in clips for k in ['whisper-hello','whisper-chat']),'clips':clips})
 manifest={'version':1,'language':'ko','engine':'Qwen3-TTS local offline authoring','models':MODELS,'ageVerification':'Target age and timbre are prompted, not verified human age. Listening review is required.','privateSpeechMode':'normal-conversation','voices':entries,'lines':spec['lines']}
 out=ROOT/'public/audio/npcs/catalog.json';out.write_text(json.dumps(manifest,ensure_ascii=False,indent=2)+'\n')
 print(json.dumps({'voices':len(entries),'privateConversationVoices':sum(v['privateConversationSupported'] for v in entries),'files':sum(len(v['clips']) for v in entries),'bytes':sum(c['bytes'] for v in entries for c in v['clips'].values())}),flush=True)
if __name__=='__main__':
 p=argparse.ArgumentParser();p.add_argument('--work',type=Path,required=True);write_catalog(p.parse_args().work)
