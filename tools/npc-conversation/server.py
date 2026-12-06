"""Loopback-only Korean STT -> local LLM -> existing synthetic NPC voice.

No cloud inference, transcript logging or persistent conversation storage.
The same server also serves dist/, avoiding browser loopback restrictions.
"""
import argparse, base64, io, json, os, queue, re, secrets, subprocess, threading, time, wave
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass, field
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from tempfile import TemporaryDirectory
from urllib.parse import urlsplit, parse_qs

ROOT = Path(__file__).resolve().parents[2]
MAX_AUDIO = 2_000_000

@dataclass
class Session:
    voice: str
    name: str
    activity: str
    cancelled: threading.Event = field(default_factory=threading.Event)
    history: list = field(default_factory=list)
    touched: float = field(default_factory=time.monotonic)
    busy: bool = False
    planning: dict = field(default_factory=dict)

def planning_context(path):
    q = parse_qs(urlsplit(path).query)
    if q.get('planning') != ['1']:
        return {}
    take = lambda key: q.get(key,[''])[0]
    return {'phase': take('phase') if take('phase') in {'place','schedule','complete'} else 'place',
        'place': 'cafe' if take('place') == 'cafe' else '',
        'time': take('time') if re.fullmatch(r'(09|1\d|2[0-2]):00',take('time')) else '',
        'date': take('date')[:40]}

def clean_reply(text):
    text = re.sub(r'<think>.*?</think>', '', text, flags=re.S)
    text = re.sub(r'<[^>]*>|[*#`]', '', text).strip()
    text = re.sub(r'[^\w\s.,!?…·:()%-]', '', text).strip()
    # Short turns reduce generation latency and leave the user room to respond.
    return text[:180].strip()

def korean_reply(text):
    return bool(re.search('[가-힣]',text)) and not re.search('[\u3040-\u30ff\u4e00-\u9fff]',text)

class Engine:
    def __init__(self, models):
        self.models = models
        self.ready = False
        self.error = None
        self.references = {}
        self.catalog = json.loads((ROOT/'public/audio/npcs/catalog.json').read_text())

    def load(self):
        try:
            from mlx_lm import load
            from mlx_audio.tts.utils import load_model
            from mlx_whisper.load_models import load_model as load_whisper
            from mlx_whisper.transcribe import ModelHolder
            import mlx.core as mx
            self.chat, self.tokenizer = load(str(self.models/'chat'))
            self.tts = load_model(self.models/'base')
            # Match transcribe's holder so the model isn't loaded a second time.
            ModelHolder.model = load_whisper(str(self.models/'stt'), dtype=mx.float16)
            ModelHolder.model_path = str(self.models/'stt')
            self.ready = True
            print('Local NPC AI ready (no microphone is opened by the server).', flush=True)
        except Exception as error:
            self.error = type(error).__name__
            print(f'Local model loading failed: {self.error}', flush=True)

    def turn(self, session, audio, mime, emit=None):
        import numpy as np
        import imageio_ffmpeg
        import mlx_whisper
        from mlx_lm import stream_generate
        from mlx_lm.sample_utils import make_sampler
        import mlx.core as mx
        started = time.monotonic()
        timings = {}
        stamp = lambda: round((time.monotonic()-started)*1000)
        if session.cancelled.is_set():
            return None
        ffmpeg = imageio_ffmpeg.get_ffmpeg_exe()
        with TemporaryDirectory(prefix='neary-npc-') as temp:
            directory = Path(temp)
            source = directory/'input.audio'
            source.write_bytes(audio)
            raw = subprocess.run([ffmpeg,'-nostdin','-v','error','-i',str(source),'-t','12',
                '-ac','1','-ar','16000','-f','f32le','pipe:1'], capture_output=True, check=True, timeout=20).stdout
            samples = np.frombuffer(raw, dtype='<f4').copy()
            if len(samples) < 4800 or np.sqrt(np.mean(samples**2)) < .004:
                return {'silent': True}
            result = mlx_whisper.transcribe(samples, path_or_hf_repo=str(self.models/'stt'),
                language='ko', verbose=None, condition_on_previous_text=False, temperature=0,
                no_speech_threshold=.55, initial_prompt='한국어로 나누는 편안한 대화.')
            timings['sttMs'] = stamp()
            transcript = result['text'].strip()[:500]
            segments = result.get('segments', [])
            if not transcript or segments and all(s.get('no_speech_prob',0) > .65 for s in segments):
                return {'silent': True}
            if session.cancelled.is_set():
                return None
            activity = {'cards':'카드게임','fishing':'낚시','campfire':'불멍','whisper':'편안한 대화'}.get(session.activity,'편안한 대화')
            plan = session.planning
            planning = (f' 작당모의 약속 논의 중: 단계={plan.get("phase")}, 장소={"카페" if plan.get("place") else "미정"}, '
                f'날짜={plan.get("date") or "미정"}, 시간={plan.get("time") or "미정"}. 실제 예약 완료로 말하지 않는다.') if plan else ''
            system = (f'너는 Neary VR의 가상 NPC {session.name}. 지금 {activity} 중이다. '
                '사용자의 말과 이전 맥락에 구체적으로 반응한다. 한국어 존댓말로 자연스럽게, 20~35자의 짧은 한 문장만 답한다. '
                '모르면 모른다고 답하고 대본이나 사용자 말을 반복하지 않는다. 영어·이모지·생각 과정·동작 지시문은 쓰지 않는다. '
                '실제 사람인 척하지 않는다.'+planning)
            messages = [{'role':'system','content':system}] + session.history[-8:] + [{'role':'user','content':transcript}]
            reply = ''
            for attempt in range(2):
                prompt = self.tokenizer.apply_chat_template(messages, tokenize=False, add_generation_prompt=True, enable_thinking=False)
                parts = []
                for response in stream_generate(self.chat, self.tokenizer, prompt=prompt, max_tokens=96,
                    sampler=make_sampler(temp=.35 if attempt==0 else 0, top_p=.85)):
                    if session.cancelled.is_set():
                        return None
                    timings.setdefault('firstTokenMs',stamp())
                    parts.append(response.text)
                    candidate=clean_reply(''.join(parts))
                    if len(candidate)>=12 and re.search(r'[.!?]$',candidate) and korean_reply(candidate):
                        break
                reply = clean_reply(''.join(parts))
                if korean_reply(reply):
                    break
                messages[-1] = {'role':'user','content':transcript+'\n답변은 한글로만 짧게 해주세요.'}
            if session.cancelled.is_set():
                return None
            if not korean_reply(reply):
                raise ValueError('Cannot produce a Korean spoken reply')
            timings['replyMs'] = stamp()
            catalog = self.catalog
            voice = next(v for v in catalog['voices'] if v['id'] == session.voice)
            reference = ROOT/'public'/voice['clips']['whisper-hello']['file']
            if session.voice not in self.references:
                raw_ref = subprocess.run([ffmpeg,'-nostdin','-v','error','-i',str(reference),'-ac','1',
                    '-ar','24000','-f','f32le','pipe:1'],capture_output=True,check=True,timeout=10).stdout
                self.references[session.voice] = mx.array(np.frombuffer(raw_ref,dtype='<f4').copy())
            chunks, sample_rate, sequence, sample_count = [], 24000, 0, 0
            for part in self.tts.generate(text=reply, lang_code='Korean', ref_audio=self.references[session.voice],
                ref_text=catalog['lines']['whisper-hello']['text'], max_tokens=200,
                temperature=.7, top_p=.9, verbose=False, stream=True, streaming_interval=.5):
                if session.cancelled.is_set():
                    return None
                chunk = np.asarray(part.audio).reshape(-1)
                sample_rate = part.sample_rate
                if not np.isfinite(chunk).all():
                    raise ValueError('Invalid generated voice')
                if not len(chunk):
                    continue
                sample_count += len(chunk)
                if emit:
                    # Fixed gain and soft limiting preserve continuity across
                    # chunks; no per-chunk loudness pumping or full-file encode.
                    output = (np.tanh(chunk*1.25)*.55*32767).astype('<i2')
                    stream = io.BytesIO()
                    with wave.open(stream,'wb') as file:
                        file.setnchannels(1);file.setsampwidth(2);file.setframerate(sample_rate);file.writeframes(output.tobytes())
                    if sequence == 0:
                        timings['firstAudioMs'] = stamp()
                    emit({'event':'audio','sequence':sequence,'audio':base64.b64encode(stream.getvalue()).decode(),
                        'mime':'audio/wav','voiceId':session.voice,'text':reply if sequence == 0 else ''})
                    sequence += 1
                else:
                    chunks.append(chunk)
            if not sample_count or session.cancelled.is_set():
                return None
            if emit:
                session.history.extend([{'role':'user','content':transcript},{'role':'assistant','content':reply}])
                session.history = session.history[-8:]
                timings['totalMs'] = stamp()
                return {'voiceId':session.voice,'timings':timings}
            output = np.concatenate(chunks).astype(np.float32)
            if not np.isfinite(output).all() or len(output) < sample_rate*.3:
                raise ValueError('Invalid generated voice')
            output = np.clip(output, -1, 1)
            wav = directory/'reply.wav'
            with wave.open(str(wav),'wb') as file:
                file.setnchannels(1);file.setsampwidth(2);file.setframerate(sample_rate)
                file.writeframes((output*32767).astype('<i2').tobytes())
            normalized = directory/'reply.m4a'
            subprocess.run([ffmpeg,'-nostdin','-v','error','-i',str(wav),'-ac','1',
                '-af','loudnorm=I=-23:LRA=7:TP=-2','-ar','24000','-c:a','aac','-b:a','48k',
                '-movflags','+faststart',str(normalized)], check=True, timeout=20)
            if session.cancelled.is_set():
                return None
            session.history.extend([{'role':'user','content':transcript},{'role':'assistant','content':reply}])
            session.history = session.history[-8:]
            # Text is used internally, never rendered as subtitles.
            return {'audio':base64.b64encode(normalized.read_bytes()).decode(), 'mime':'audio/mp4',
                'text':reply, 'voiceId':session.voice,'timings':{**timings,'totalMs':stamp()}}

class Service:
    def __init__(self, models, port):
        self.engine = Engine(models)
        self.token = secrets.token_urlsafe(32)
        self.sessions = {}
        self.lock = threading.Lock()
        self.worker = ThreadPoolExecutor(max_workers=1)
        self.port = port
        self.origins = {f'http://127.0.0.1:{port}',f'http://localhost:{port}',
            'http://127.0.0.1:4173','http://localhost:4173','https://kkwarchive23.github.io'}
        self.worker.submit(self.engine.load)

    def prune(self):
        for key, session in list(self.sessions.items()):
            if session.cancelled.is_set() or time.monotonic()-session.touched > 120:
                session.cancelled.set()
                self.sessions.pop(key, None)

def handler_for(service):
    class Handler(SimpleHTTPRequestHandler):
        def __init__(self,*args,**kwargs):
            super().__init__(*args,directory=str(ROOT/'dist'),**kwargs)

        def log_message(self,*args):
            pass  # Do not log user audio, transcript, session IDs or auth tokens.

        def allowed(self):
            return (self.headers.get('Host') in {f'127.0.0.1:{service.port}',f'localhost:{service.port}'}
                and self.headers.get('Origin') in service.origins | {None})

        def end_headers(self):
            origin = self.headers.get('Origin')
            if origin in service.origins:
                self.send_header('Access-Control-Allow-Origin',origin)
                self.send_header('Vary','Origin')
                self.send_header('Access-Control-Allow-Private-Network','true')
            self.send_header('Cache-Control','no-store')
            self.send_header('X-Content-Type-Options','nosniff')
            super().end_headers()

        def json(self,status,data):
            body = json.dumps(data,ensure_ascii=False).encode()
            self.send_response(status);self.send_header('Content-Type','application/json; charset=utf-8')
            self.send_header('Content-Length',str(len(body)));self.end_headers()
            try:
                self.wfile.write(body)
            except (BrokenPipeError,ConnectionResetError):
                pass

        def stream_turn(self,session,body,mime):
            events = queue.Queue(maxsize=4)
            def publish(event):
                while not session.cancelled.is_set():
                    try:
                        events.put(event,timeout=.2);return
                    except queue.Full:
                        continue
                raise InterruptedError('Session ended')
            def produce():
                try:
                    result = service.engine.turn(session,body,mime,emit=publish)
                    if result is not None and not session.cancelled.is_set():
                        publish({**result,'event':'done'})
                    elif not session.cancelled.is_set():
                        publish({'event':'error'})
                except Exception:
                    if not session.cancelled.is_set():
                        publish({'event':'error'})
                finally:
                    session.busy=False;service.inference_busy=False
            service.worker.submit(produce)
            self.send_response(200);self.send_header('Content-Type','application/x-ndjson; charset=utf-8')
            self.send_header('X-Accel-Buffering','no');self.end_headers()
            completed=False;deadline=time.monotonic()+120
            try:
                while not session.cancelled.is_set() and time.monotonic()<deadline:
                    try:
                        event=events.get(timeout=.2)
                    except queue.Empty:
                        continue
                    self.wfile.write((json.dumps(event,ensure_ascii=False)+'\n').encode());self.wfile.flush()
                    session.touched=time.monotonic()
                    if event['event'] in {'done','error'}:
                        completed=event['event']=='done';return
            except (BrokenPipeError,ConnectionResetError):
                pass
            finally:
                if not completed:
                    session.cancelled.set()

        def do_OPTIONS(self):
            if not self.allowed():
                self.json(403,{'error':'Forbidden origin'});return
            self.send_response(204)
            self.send_header('Access-Control-Allow-Methods','GET, POST, OPTIONS')
            self.send_header('Access-Control-Allow-Headers','Content-Type, X-Neary-Token')
            self.end_headers()

        def do_GET(self):
            if not self.allowed():
                self.json(403,{'error':'Forbidden origin'});return
            path = urlsplit(self.path).path
            if path == '/api/npc/health':
                self.json(200,{'service':'neary-local-npc','version':1,'ready':service.engine.ready,
                    'error':service.engine.error,'token':service.token,'streaming':True});return
            # Dist may have the production /neary_VR/ base or a relative base.
            if path.startswith('/neary_VR/'):
                self.path = self.path.removeprefix('/neary_VR')
            super().do_GET()

        def do_POST(self):
            if not self.allowed() or not secrets.compare_digest(self.headers.get('X-Neary-Token',''),service.token):
                self.json(403,{'error':'Forbidden'});return
            length = int(self.headers.get('Content-Length','0'))
            if not 0 < length <= MAX_AUDIO:
                self.json(413,{'error':'Audio too large'});return
            path = urlsplit(self.path).path
            try:
                body = self.rfile.read(length)
                with service.lock:
                    service.prune()
                    if path == '/api/npc/start':
                        if not service.engine.ready:
                            self.json(503,{'error':'Local models are not ready'});return
                        data = json.loads(body)
                        voices = json.loads((ROOT/'public/audio/npcs/catalog.json').read_text())['voices']
                        if data.get('voiceId') not in {v['id'] for v in voices}:
                            self.json(400,{'error':'Unknown voice'});return
                        if len(service.sessions) >= 8:
                            self.json(429,{'error':'Too many sessions'});return
                        session_id = secrets.token_urlsafe(24)
                        service.sessions[session_id] = Session(data['voiceId'],str(data.get('name','NPC'))[:30],str(data.get('activity','whisper'))[:20])
                        self.json(200,{'sessionId':session_id});return
                    session_id = path.rsplit('/',1)[-1]
                    session = service.sessions.get(session_id)
                    if not session:
                        self.json(404,{'error':'Session ended'});return
                    session.touched = time.monotonic()
                    if path.startswith('/api/npc/end/'):
                        session.cancelled.set();service.sessions.pop(session_id,None)
                        self.json(200,{'ended':True});return
                    if not path.startswith('/api/npc/turn/') or not self.headers.get('Content-Type','').startswith('audio/'):
                        self.json(400,{'error':'Expected recorded audio'});return
                    if session.busy or getattr(service,'inference_busy',False) or any(s.busy for s in service.sessions.values()):
                        self.json(429,{'error':'Local inference busy'});return
                    session.busy = True;service.inference_busy=True
                    session.planning = planning_context(self.path)
                streaming = 'application/x-ndjson' in self.headers.get('Accept','')
                try:
                    if streaming:
                        self.stream_turn(session,body,self.headers.get('Content-Type'));return
                    result = service.worker.submit(service.engine.turn,session,body,self.headers.get('Content-Type')).result(timeout=120)
                    session.touched = time.monotonic()
                    if result is None or session.cancelled.is_set():
                        self.json(410,{'error':'Session ended'})
                    else:
                        self.json(200,result)
                finally:
                    if not streaming:
                        session.busy = False;service.inference_busy=False
            except Exception as error:
                if 'session' in locals():
                    session.cancelled.set()
                self.json(500,{'error':f'Local inference failed ({type(error).__name__})'})
    return Handler

def main():
    p = argparse.ArgumentParser()
    p.add_argument('--models',type=Path,required=True)
    p.add_argument('--port',type=int,default=8787)
    args = p.parse_args()
    if not (ROOT/'dist/index.html').exists():
        p.error('Run npm run build first.')
    for folder in ['chat','stt','base']:
        if not (args.models/folder/'config.json').exists():
            p.error(f'Missing {folder} model. Run download.py first.')
    service = Service(args.models,args.port)
    http = ThreadingHTTPServer(('127.0.0.1',args.port),handler_for(service))
    print(f'Neary VR + local NPC AI: http://127.0.0.1:{args.port}/ (Ctrl+C to stop)',flush=True)
    try:
        http.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        for session in list(service.sessions.values()):
            session.cancelled.set()
        http.server_close();service.worker.shutdown(wait=True,cancel_futures=True)

if __name__ == '__main__':
    main()
