"""Offline, free local Qwen3-TTS voice bank. See docs/npc-voice.md.
Design synthetic references, then reuse them for stable per-NPC timbre.
Whisper references use the model's breathy, unvoiced delivery instruction;
no pitch shift, rate shift, filtered speech or volume-only whisper substitute.
"""
import argparse, gc, hashlib, json, os, subprocess, time, wave
from pathlib import Path
import numpy as np
from catalog import periodicity, write_catalog, MODELS
import mlx.core as mx
import imageio_ffmpeg
from mlx_audio.tts.utils import load_model

ROOT=Path(__file__).resolve().parents[2]
SPEC=json.loads((Path(__file__).parent/'spec.json').read_text())
def wav_write(path,audio,sr):
 audio=np.asarray(audio,dtype=np.float32).flatten()
 if not np.isfinite(audio).all() or len(audio)<sr*.3 or len(audio)>sr*20 or np.sqrt(np.mean(audio**2))<.001:raise ValueError(f'Invalid generated audio: {path}')
 path.parent.mkdir(parents=True,exist_ok=True)
 # Preserve breathing and dynamics; only prevent clipping, no voice transformation.
 audio*=min(1.,.96/max(float(np.max(np.abs(audio))),.001))
 with wave.open(str(path),'wb') as f:f.setnchannels(1);f.setsampwidth(2);f.setframerate(sr);f.writeframes((audio*32767).astype('<i2').tobytes())
 return len(audio)/sr

def whisper_prompt(v):
 return f"A Korean {'woman' if v['gender']=='female' else 'man'}, age {v['ageGroup']+5}. Very close-microphone ASMR whispering. Speak entirely with unvoiced airflow, a dry breathy whisper, absolutely no vocal cord vibration and no melodic pitch. Intimate hushed articulation with audible consonants. Do not speak in a normal soft voice."

def synth(model,text,seed,**kwargs):
 mx.random.seed(seed);parts=list(model.generate(text=text,lang_code='Korean',max_tokens=220,temperature=.7,top_p=.9,verbose=False,**kwargs))
 audio=np.concatenate([np.asarray(p.audio) for p in parts]);return audio,parts[0].sample_rate

def main():
 p=argparse.ArgumentParser();p.add_argument('--models',type=Path,required=True);p.add_argument('--work',type=Path,required=True);p.add_argument('--phase',choices=['design','whispers','clips','all'],default='all');p.add_argument('--limit',type=int);p.add_argument('--normal-only',action='store_true');p.add_argument('--attempts',type=int,default=3);a=p.parse_args()
 voices=SPEC['voices'][:a.limit] if a.limit else SPEC['voices'];start=time.time()
 if a.phase in ['design','whispers','all']:
  model=load_model(a.models/'design')
  for v in voices:
   for mode in (['whisper'] if a.phase=='whispers' else ['normal'] if a.normal_only else ['normal','whisper']):
    out=a.work/v['id']/f'{mode}.wav'
    if out.exists():continue
    style=whisper_prompt(v) if mode=='whisper' else v['description']+' Speak at a comfortable natural volume, with a kind, relaxed tone.'
    for attempt in range(a.attempts):
     audio,sr=synth(model,SPEC['whisperReferenceText'] if mode=='whisper' else SPEC['referenceText'],137+(v['variant']-1)+attempt if mode=='whisper' else v['seed']+attempt*13,instruct=style)
     if mode=='whisper' and v.get('referenceTrim') and len(audio)>sr*12:
      trim=v['referenceTrim'];audio=audio[int(trim['start']*sr):int(trim['end']*sr)]
     score=periodicity(audio,sr) if mode=='whisper' else None
     if len(audio)>sr*12:continue
     if mode!='whisper' or score<.35:break
    if mode=='whisper' and score>=.35:
     print(json.dumps({'rejectedWhisper':v['id'],'score':score}),flush=True);continue
    if len(audio)>sr*12:raise ValueError(f'Overlong reference rejected: {v["id"]}')
    duration=wav_write(out,audio,sr)
    print(json.dumps({'reference':v['id'],'mode':mode,'duration':duration,'voicedFraction':score,'elapsed':time.time()-start}),flush=True)
  del model;gc.collect();mx.clear_cache()
 if a.phase in ['clips','all']:
  model=load_model(a.models/'base');whisper_model=None
  for v in voices:
   for i,(line,meta) in enumerate(SPEC['lines'].items()):
    dst=ROOT/'public/audio/npcs'/v['id']/f'{line}.m4a'
    if meta['mode']=='whisper' and not (a.work/v['id']/'whisper.wav').exists():continue
    if dst.exists():continue
    src=a.work/v['id']/f'{line}.wav'
    if line=='whisper-hello':
     with wave.open(str(a.work/v['id']/'whisper.wav')) as f:sr=f.getframerate();audio=np.frombuffer(f.readframes(f.getnframes()),'<i2').astype(np.float32)/32768
    else:
     audio,sr=synth(model,meta['text'],v['seed']+i,ref_audio=str(a.work/v['id']/f"{meta['mode']}.wav"),ref_text=SPEC['whisperReferenceText'] if meta['mode']=='whisper' else SPEC['referenceText'])
    score=periodicity(audio,sr) if meta['mode']=='whisper' else None
    if score is not None and score>=.4:
     if whisper_model is None:whisper_model=load_model(a.models/'design')
     for attempt in range(8):
      audio,sr=synth(whisper_model,meta['text'],137+(v['variant']-1)+attempt,instruct=whisper_prompt(v));score=periodicity(audio,sr)
      if score<.4:break
     if score>=.4:
      print(json.dumps({'unsupportedWhisperLine':v['id'],'line':line,'score':score}),flush=True);continue
    duration=wav_write(src,audio,sr);dst.parent.mkdir(parents=True,exist_ok=True)
    subprocess.run([imageio_ffmpeg.get_ffmpeg_exe(),'-nostdin','-v','error','-y','-i',str(src),'-ac','1','-af','loudnorm=I=-23:LRA=7:TP=-2','-ar','24000','-c:a','aac','-b:a','48k','-movflags','+faststart',str(dst)],check=True)
    print(json.dumps({'voice':v['id'],'line':line,'duration':duration,'voicedFraction':score,'bytes':dst.stat().st_size,'elapsed':time.time()-start}),flush=True)
  del model;gc.collect();mx.clear_cache()
 write_catalog(a.work)
if __name__=='__main__':main()
