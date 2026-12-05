"""Loopback-only Korean STT -> local LLM -> existing synthetic NPC voice.

No cloud inference, transcript logging or persistent conversation storage.
The same server also serves dist/, avoiding browser loopback restrictions.
"""
import argparse, base64, io, json, os, re, secrets, subprocess, threading, time, wave
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass, field
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from tempfile import TemporaryDirectory
from urllib.parse import urlsplit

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

    def turn(self, session, audio, mime):
        import numpy as np
        import imageio_ffmpeg
        import mlx_whisper
        from mlx_lm import stream_generate
        from mlx_lm.sample_utils import make_sampler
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
            transcript = result['text'].strip()[:500]
            segments = result.get('segments', [])
            if not transcript or segments and all(s.get('no_speech_prob',0) > .65 for s in segments):
                return {'silent': True}
            if session.cancelled.is_set():
                return None
            activity = {'cards':'카드게임','fishing':'낚시','campfire':'불멍','whisper':'편안한 대화'}.get(session.activity,'편안한 대화')
            system = (f'너는 Neary VR 공간에서 사용자와 대화하는 가상의 NPC {session.name}이다. '
                f'지금 {activity} 중이다. 사용자의 실제 말에 구체적으로 반응하고 대화 맥락을 기억한다. '
                '자연스러운 한국어 존댓말로 한두 문장, 80자 이내로 답한다. '
                '모르면 모른다고 말한다. 사용자의 말을 반복하거나 혼자 대본처럼 이어 말하지 않는다. '
                '이모지, 괄호 지시문, 영어, 생각 과정은 출력하지 않는다. 현실 사람인 척하지 않는다.')
            messages = [{'role':'system','content':system}] + session.history[-8:] + [{'role':'user','content':transcript}]
            reply = ''
            for attempt in range(2):
                prompt = self.tokenizer.apply_chat_template(messages, tokenize=False, add_generation_prompt=True, enable_thinking=False)
                parts = []
                for response in stream_generate(self.chat, self.tokenizer, prompt=prompt, max_tokens=140,
                    sampler=make_sampler(temp=.35 if attempt==0 else 0, top_p=.85)):
                    if session.cancelled.is_set():
                        return None
                    parts.append(response.text)
                reply = clean_reply(''.join(parts))
                if korean_reply(reply):
                    break
                messages[-1] = {'role':'user','content':transcript+'\n답변은 한글로만 짧게 해주세요.'}
            if session.cancelled.is_set():
                return None
            if not korean_reply(reply):
                raise ValueError('Cannot produce a Korean spoken reply')
            catalog = json.loads((ROOT/'public/audio/npcs/catalog.json').read_text())
            voice = next(v for v in catalog['voices'] if v['id'] == session.voice)
            reference = ROOT/'public'/voice['clips']['whisper-hello']['file']
            ref = directory/'reference.wav'
            subprocess.run([ffmpeg,'-nostdin','-v','error','-i',str(reference),'-ac','1',str(ref)], check=True, timeout=10)
            chunks, sample_rate = [], 24000
            for part in self.tts.generate(text=reply, lang_code='Korean', ref_audio=str(ref),
                ref_text=catalog['lines']['whisper-hello']['text'], max_tokens=200,
                temperature=.7, top_p=.9, verbose=False, stream=True, streaming_interval=.5):
                if session.cancelled.is_set():
                    return None
                chunks.append(np.asarray(part.audio).reshape(-1))
                sample_rate = part.sample_rate
            if not chunks or session.cancelled.is_set():
                return None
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
                'text':reply, 'voiceId':session.voice}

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
                    'error':service.engine.error,'token':service.token});return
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
                    if session.busy or any(s.busy for s in service.sessions.values()):
                        self.json(429,{'error':'Local inference busy'});return
                    session.busy = True
                try:
                    result = service.worker.submit(service.engine.turn,session,body,self.headers.get('Content-Type')).result(timeout=120)
                    session.touched = time.monotonic()
                    if result is None or session.cancelled.is_set():
                        self.json(410,{'error':'Session ended'})
                    else:
                        self.json(200,result)
                finally:
                    session.busy = False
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
