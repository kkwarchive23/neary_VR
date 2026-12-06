"""Lightweight API/lifecycle regression tests; no GPU/model downloads."""
import json, sys, threading, unittest
from http.client import HTTPConnection
from types import SimpleNamespace
from http.server import ThreadingHTTPServer
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
sys.path.insert(0,str(Path(__file__).parent))
from server import handler_for, Session, clean_reply, korean_reply, planning_context

class ServiceTests(unittest.TestCase):
    def setUp(self):
        self.service = SimpleNamespace(port=0,token='test-token',origins={'https://kkwarchive23.github.io'},
            engine=SimpleNamespace(ready=True,error=None,turn=lambda *args:{'silent':True}),
            sessions={},lock=threading.Lock(),worker=ThreadPoolExecutor(max_workers=1),prune=lambda:None)
        self.http = ThreadingHTTPServer(('127.0.0.1',0),handler_for(self.service))
        self.service.port = self.http.server_port
        self.thread = threading.Thread(target=self.http.serve_forever,daemon=True);self.thread.start()

    def tearDown(self):
        self.http.shutdown();self.http.server_close();self.thread.join();self.service.worker.shutdown()

    def request(self,path,body=None,headers=None,method='POST'):
        c = HTTPConnection('127.0.0.1',self.service.port)
        c.request(method,path,body,headers or {});r=c.getresponse();data=json.loads(r.read());c.close();return r.status,data

    def test_origin_host_and_token(self):
        self.assertEqual(self.request('/api/npc/health',method='GET')[0],200)
        self.assertEqual(self.request('/api/npc/health',headers={'Origin':'https://evil.example'},method='GET')[0],403)
        self.assertEqual(self.request('/api/npc/health',headers={'Host':'rebinding.example'},method='GET')[0],403)
        self.assertEqual(self.request('/api/npc/start','{}')[0],403)

    def test_public_site_cors_without_local_page_navigation(self):
        origin = 'https://kkwarchive23.github.io'
        c = HTTPConnection('127.0.0.1',self.service.port)
        c.request('OPTIONS','/api/npc/start',headers={'Origin':origin,
            'Access-Control-Request-Method':'POST','Access-Control-Request-Headers':'content-type,x-neary-token'})
        r = c.getresponse()
        self.assertEqual(r.status,204)
        self.assertEqual(r.getheader('Access-Control-Allow-Origin'),origin)
        self.assertIn('POST',r.getheader('Access-Control-Allow-Methods'))
        self.assertIn('X-Neary-Token',r.getheader('Access-Control-Allow-Headers'))
        r.read();c.close()
        self.assertEqual(self.request('/api/npc/health',headers={'Origin':origin},method='GET')[0],200)

    def test_valid_voice_turn_cancel_and_late_turn(self):
        headers={'X-Neary-Token':'test-token','Content-Type':'application/json'}
        self.assertEqual(self.request('/api/npc/start','{"voiceId":"fake"}',headers)[0],400)
        code,result=self.request('/api/npc/start',json.dumps({'voiceId':'ko-female-20-1','name':'롤리'}),headers)
        self.assertEqual(code,200);key=result['sessionId'];session=self.service.sessions[key]
        audio={**headers,'Content-Type':'audio/webm'}
        self.assertEqual(self.request('/api/npc/turn/'+key,b'audio',audio),(200,{'silent':True}))
        self.assertEqual(self.request('/api/npc/end/'+key,'{}',headers)[0],200)
        self.assertTrue(session.cancelled.is_set())
        self.assertEqual(self.request('/api/npc/turn/'+key,b'audio',audio)[0],404)

    def test_busy_session_does_not_queue_overlapping_inference(self):
        self.service.sessions['busy']=Session('ko-female-20-1','롤리','whisper',busy=True)
        self.assertEqual(self.request('/api/npc/turn/busy',b'audio',{'X-Neary-Token':'test-token','Content-Type':'audio/webm'})[0],429)

    def test_stream_arrives_before_generation_finishes_and_preserves_planning(self):
        gate=threading.Event()
        def turn(session,audio,mime,emit):
            emit({'event':'audio','sequence':0,'audio':'AAAA','mime':'audio/wav','voiceId':session.voice})
            gate.wait(3)
            return {'timings':{'firstAudioMs':12}}
        self.service.engine.turn=turn
        session=Session('ko-female-20-1','롤리','whisper');self.service.sessions['stream']=session
        c=HTTPConnection('127.0.0.1',self.service.port)
        c.request('POST','/api/npc/turn/stream?planning=1&phase=schedule&place=cafe&time=14%3A00',b'audio',
            {'X-Neary-Token':'test-token','Content-Type':'audio/webm','Accept':'application/x-ndjson'})
        r=c.getresponse();self.assertEqual(r.status,200)
        try:
            self.assertEqual(json.loads(r.readline())['event'],'audio')
            self.assertFalse(gate.is_set());self.assertEqual(session.planning['time'],'14:00')
        finally:
            gate.set()
        self.assertEqual(json.loads(r.readline())['event'],'done');r.read();c.close()

    def test_end_cancels_streaming_inference_and_rejects_late_turn(self):
        def turn(session,audio,mime,emit):
            emit({'event':'audio','sequence':0});session.cancelled.wait(3);return None
        self.service.engine.turn=turn
        session=Session('ko-female-20-1','롤리','whisper');self.service.sessions['stream']=session
        c=HTTPConnection('127.0.0.1',self.service.port)
        c.request('POST','/api/npc/turn/stream',b'audio',{'X-Neary-Token':'test-token','Content-Type':'audio/webm','Accept':'application/x-ndjson'})
        r=c.getresponse();self.assertEqual(json.loads(r.readline())['event'],'audio')
        self.assertEqual(self.request('/api/npc/end/stream','{}',{'X-Neary-Token':'test-token'})[0],200)
        self.assertTrue(session.cancelled.is_set());self.assertEqual(r.read(),b'');c.close()

    def test_planning_context_is_bounded_and_does_not_persist_after_leaving_panel(self):
        self.assertEqual(planning_context('/turn/a'),{})
        plan=planning_context('/turn/a?planning=1&phase=invalid&place=elsewhere&time=99:99&date='+'a'*100)
        self.assertEqual(plan,{'phase':'place','place':'','time':'','date':'a'*40})

    def test_strip_thought_and_limit_spoken_turn(self):
        self.assertEqual(clean_reply('<think>private thoughts</think> **축하해요!**'),'축하해요!')
        self.assertEqual(clean_reply('발표를 잘 마치셨네요~ 😊'),'발표를 잘 마치셨네요')
        self.assertEqual(len(clean_reply('가'*500)),180)
        self.assertTrue(korean_reply('민지 씨, 발표를 잘 마치셨다니 축하해요.'))
        self.assertFalse(korean_reply('오늘 잘听了'))
        self.assertFalse(korean_reply('Hello'))

if __name__=='__main__':
    unittest.main()
