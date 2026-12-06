# Gemini Live 음성 연결

현재 기본 공급자는 `gemini`다. 귓속말을 수락하거나 NPC가 있는 관계의 방에 실제로 참여하면 마이크로 말하고 NPC의 음성 답변을 듣는다. 텍스트 입력, 자막, 마이크 버튼은 없다. 공간·가구·Figma UI·공용 작당모의 배치와 기존 Esc 단계 복귀는 유지한다.

## 이 컴퓨터에서 실행

Node.js 22 이상이 필요하다. 프로젝트 폴더에서:

```sh
npm ci
npm run gemini:key
npm run gemini:start
```

`gemini:key`는 macOS의 가려진 입력창을 열어 키를 `.env.gemini.local`에 권한 0600으로 저장한다. Google AI Studio의 [API 키 페이지](https://aistudio.google.com/api-keys)에서 **Free Tier 프로젝트**의 실제 키를 복사한다. 다른 OS에서는 Git에서 제외한 이 파일을 직접 만들 수 있다:

```dotenv
GEMINI_API_KEY=여기에_실제_키를_이_컴퓨터에서만_등록
```

실제 키를 채팅·GitHub 변수·소스·스크린샷에 넣지 않는다. `.env.gemini.local`은 `VITE_` 이름을 사용하지 않으며 브라우저 빌드에서 읽지 않는다. 긴 키는 서버의 Google SDK에서만 사용한다. 설정을 바꾸면 키 발급기를 재시작한다.

이 Mac에는 키 발급기를 터미널 검사 세션과 분리한 백그라운드 프로세스로 실행했다. OS 로그인 시 자동 시작을 설치한 것은 아니다. 컴퓨터 재시작 후에는 위의 `gemini:start`를 실행한다. 이 서비스는 마이크나 스피커를 직접 열지 않는다.

[기존 사이트](https://kkwarchive23.github.io/neary_VR/)를 그대로 사용한다. 사이트를 localhost로 이동할 필요는 없다. 최초 Chrome 마이크/로컬 네트워크 접근 권한은 필요하다. Gemini 클라우드에 연결하므로 인터넷도 필요하지만 이 컴퓨터에서 MLX 모델을 실행하거나 약 4.5GB 모델을 내려받을 필요는 없다.

## 첫 인사와 대화 흐름

새 통화에서 사용자가 인사하면 NPC도 짧게 인사하고 “오늘 뭐 하셨어요?”, “오늘 하루는 어떠셨어요?”처럼 일상적인 안부 하나로 시작한다. 주제를 정해 달라고 묻거나 상담원처럼 시작하지 않도록 지침을 둔다. 사용자가 먼저 구체적인 질문/이야기를 하면 그 내용을 우선하고, 같은 통화에서 첫 안부를 반복하지 않는다. 정확히 같은 녹음 문장을 매번 재생하는 방식은 아니며 NPC별 기본 음색은 유지한다. 변경된 지침은 새로 시작하는 통화부터 적용한다.

## 무료 등급과 데이터

Google AI Studio의 무료 프로젝트에서 제공하는 `gemini-3.1-flash-live-preview`를 사용한다. [공식 가격표](https://aistudio.google.com/docs/pricing#gemini-3.8-live)는 이 모델의 무료 입력·출력을 명시한다. 실제 요청량/동시 접속 한도와 제공 여부는 해당 프로젝트에 적용되는 Google 한도다. 앱은 Cloud Billing을 활성화하거나 프로젝트 등급을 변경하지 않는다. 이미 유료 등급인 프로젝트의 키를 사용하면 그 프로젝트의 요금 정책이 적용되므로, **키의 프로젝트가 Free Tier인지 확인해야 한다.**

429/무료 한도 오류는 통화를 중단하고 기존 작은 상태 안내로 알린다. 자동으로 다른 모델·유료 API·이전 로컬 목소리로 대체하거나 한도 오류를 무한 재시도하지 않는다. 키 발급기는 추가로 동시 발급·분당 발급·하루 발급 수를 제한한다. 이 자체 제한은 Google 결제 시스템의 지출 한도가 아니다.

음성은 브라우저에서 Google Gemini로 직접 전송된다. 키 발급기에는 NPC 이름·가상 ID·활동 종류만 전달하고 음성을 프록시하거나 녹음하지 않는다. 긴 키·짧은 토큰·대사·녹음을 진단 로그나 계정 저장소에 남기지 않는다. 무료 서비스의 입력/응답은 [Google 약관](https://aistudio.google.com/docs/terms)에 따라 제품 개선에 사용될 수 있다.

Gemini 음색은 공급자의 preset을 NPC ID에 따라 일관되게 배정한다. 기존 로컬 Qwen 음색과 동일한 음성이나 실제 20~60대 발성 재현을 보장하지 않는다. 관계방에서는 한 통화에 한 NPC 화자를 사용하며 실제 다중 사용자 음성 서버를 추가한 것은 아니다.

## 구조와 안전한 종료

- `tools/gemini/server.mjs`: Node HTTP 키 발급기, Google 공식 `@google/genai` 3.7.0. 루프백 Host/허용 Origin/임시 인증을 검사하고 사용 1회·20분 만료·1분 내 시작·고정 모델/목소리/지침을 제한한 토큰만 발급한다. 브라우저의 API 호출에 긴 키를 반환하지 않는다.
- `src/npc-gemini-transport.js`: Gemini Live native WebSocket. 접속 중에도 취소할 수 있고 실제 `setupComplete` 이후에만 연결 완료로 처리한다. 접속 토큰과 사용자 수락을 확인하고 실제 setup 완료 이후에만 마이크 샘플을 전송한다.
- `src/npc-gemini-capture.worklet.js`: 마이크의 연속 샘플을 16kHz PCM으로 바꾸며 44.1/48kHz와 렌더 조각 경계의 위치를 유지한다. 캡처 오디오는 로컬 스피커에 연결하지 않는다.
- `src/npc-gemini-audio.js`: 24kHz PCM을 단일 Web Audio 시계에 이어 예약한다. 조각마다 새 음성 파일/HTML audio 재생을 시작하지 않는다.
- `src/npc-gemini-conversation.js`: 수락/방 참여 후 자동 연결, 정상 말소리, 끼어들기, 작당모의 상태 전달, 권한·오류·수명 주기 정리. 공용 선택 화면은 날짜·시간 → 장소 → 완료 순서이며 같은 세션과 마이크를 유지한다. 만료 전 Google GoAway와 재개 핸들을 받으면 같은 통화를 재연결하고, 짧은 토큰 만료 시 연결을 종료한다.
- `src/npc-voice.js`: Gemini 모드에서는 사전 대사/로컬 음성 파일을 재생하지 않고 현재 NPC의 말하기 동작만 스트림에 맞춘다. 예전 음색 저장 데이터는 삭제하지 않는다.

사용자가 말하기 시작하면 로컬 확인과 Google의 `interrupted` 이벤트로 대기 중인 음성을 비운다. 생성이 먼저 끝나고 재생 큐에만 남은 음성도 중단한다. 이전 턴의 늦은 오디오 조각을 새 답변과 섞지 않는다.

통화 종료, 방 퇴장, 계단 Esc, 페이지 숨김/blur/freeze/beforeunload/pagehide에서 마이크 트랙, 캡처 노드, 접속 중/활성 WebSocket, 오디오 컨텍스트, 모든 예약 음성, 요청·타이머를 정리한다. 늦은 권한/토큰/연결/응답은 폐기한다. 포커스 복귀나 타이머만으로 마이크를 되살리지 않고 새 사용자 입력 또는 명시적 권한 허용을 기다린다.

## 배포 범위

GitHub Pages는 기존 정적 화면을 배포한다. 빌드의 `VITE_NPC_AI_PROVIDER=gemini`, `VITE_GEMINI_TOKEN_URL=http://127.0.0.1:8788`이 기본이다. 긴 API 키는 Actions에도 넣지 않는다. 현재 이 Mac에서만 가벼운 키 발급기가 실행되므로 **다른 컴퓨터의 방문자에게 이 Mac의 키/서비스가 자동 공유되지 않는다.**

다른 방문자에게 제공하려면 인증과 요청 제한을 갖춘 온라인 토큰 서비스를 별도로 배포해야 한다. `VITE_GEMINI_TOKEN_URL`은 향후 그 HTTPS 주소를 지정할 수 있게 준비했지만, 현재 루프백 서버를 인터넷에 노출하거나 공용 인증/다중 사용자 백엔드를 배포한 것은 아니다. 비공개 키를 브라우저에 넣어 이 단계를 우회하지 않는다.

예전 로컬 모델을 사용할 때만 `VITE_NPC_AI_PROVIDER=local`과 `VITE_NPC_AI_URL=http://127.0.0.1:8787`로 빌드하고 [이전 실행기](npc-conversation.md)를 실행한다. 기본 Gemini 경로가 실패할 때 몰래 로컬 AI로 돌아가지 않는다.

## 검증

- `npm run check`: 토큰 출처/인증/모델/만료/한도, 재표본화 연속성, PCM 예약/중단, WebSocket 초기 연결 취소, 기존 NPC/공간/콘텐츠 회귀 검사와 배포 빌드.
- `node scripts/check-gemini-connection.mjs <합성 한국어 WAV>`: 실제 Google 토큰/오디오 응답. 마이크·스피커를 열지 않고 음성을 파일로 남기지 않는다.
- `node scripts/check-browser-gemini-lifecycle.mjs`: 최소 화면과 가짜 서버/마이크로 수락 전 무음, 귓속말/관계방 자동 연결, 연속 재생/끼어들기, 공용 선택 중 동일 연결, 권한/한도, 늦은 권한/소켓, 숨김/종료 정리.
- `node scripts/check-browser-gemini-worklet.mjs`: 배포 번들에 포함된 워클릿을 오프라인 오디오 컨텍스트에서 렌더한다. 물리 마이크·스피커 없이 PCM 프레임을 검사한다.
- `node scripts/check-browser-public-gemini.mjs`: 실제 HTTPS Pages에서 루프백 키 발급기에 연결해 토큰 발급/해제를 확인하며 마이크는 열지 않는다.
- `node scripts/check-browser-gemini-conversation.mjs <합성 한국어 WAV>`: 실제 VR 화면, 합성 마이크, 실제 Google. 자동 음성 답변, 끼어들기, 작당모의/완료 중 같은 통화, Esc 정리, 반복 통화, 페이지 이탈.

브라우저는 `bash scripts/start-browser-qa.sh`의 `--mute-audio` 전용 환경만 사용하고 검사가 끝나면 닫는다. 합성 입력과 실제 모델 응답 검사는 물리 마이크, 사람이 듣는 음질 평가, 헤드셋 실기 검수와 구분한다.
