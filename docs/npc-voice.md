# NPC 한국어 음성

Vite/Three.js/WebXR와 GitHub Pages 기반 정적 웹에서 사전 합성한 한국어 NPC 음원을 재생한다. **‘귓속말’은 상대에게만 들리는 일반 통화 기능의 명칭이다. 발성은 관계방과 같은 또렷한 일반 대화 음성이다.** 속삭임/ASMR/무성 발성이나 의도적인 작은 음량을 사용하지 않는다.

기본 재생은 로컬 NPC의 사전 합성 대사다. 선택한 무료 로컬 AI 실행기를 켜면 사용자의 음성을 듣고 대화 맥락에 맞춰 답한다. [로컬 음성 대화 실행 방법](npc-conversation.md)을 따른다. 실제 사용자간 통화·다중 접속 음성 전송은 추가하지 않았다.

## 음색과 배정

- 남녀 × 20·30·40·50·60대 목표 × 두 가지 음색/억양 프롬프트 = 20개 후보다. 연령은 합성 설계 목표이며 실제 나이/청감 인증은 아니다 (`ageVerified:false`).
- 같은 NPC의 일반 발성 기준 음성을 관계방과 개인 통화 대사에 공통 사용한다. 기존 NPC별 배정 ID와 `neary.npc-voices.v1` 저장값을 유지하며, 개인 통화에도 전체 20개 후보를 사용한다.
- 명시적 `gender`·`ageGroup` 또는 `age`가 있으면 조건에 맞는 후보 중 사용 횟수가 적은 음색을 무작위로 고른다. 설정이 없으면 전체 후보를 사용하고 외형에서 추론하지 않는다.
- 저장 실패 시 현재 접속 메모리에서 고정한다. 다른 기기/서버와 배정을 공유하는 기능은 없다.

## 활성 조건·재생

수락된 NPC 귓속말 또는 사용자가 실제 참여한 관계방 콘텐츠만 발화한다. 보행·구경·신청 전·다른 방에서는 무음이다. 개인 통화 음성은 현재 사용자의 로컬 출력에만 재생하며 장면의 공용 스피커/다른 클라이언트에 방송하지 않는다. 발성을 소근거림으로 바꾸거나 관계방보다 음량을 줄이지 않는다.

한 오디오 출력과 짧은 대기열을 사용한다. 카드 판정, 낚시 입질/결과, 불멍의 불 세기에 맞춰 대사를 출력한다. 귓속말의 작성된 인사/대화 유도 문장은 반복 루프로 말하지 않는다. 퇴장·귓속말 종료에서 즉시 재생/대기를 취소하고 숨김/포커스 이탈과 늦은 비동기 이벤트도 정리한다. 최신 자동 통화 요청에 따라 공용 작당모의와 관계방 콘텐츠 완료는 통화 종료로 보지 않으며 실제 참여 중에는 대화를 유지한다.

사용자 요청으로 웹·XR의 NPC 대사 자막과 마이크 온·오프 UI를 제거했다. 내부 재생 이벤트/검사 이력은 유지하지만 화면에 원문을 표시하지 않는다. 기존 Figma 튜토리얼·참여/나가기 UI는 보존한다. 로컬 AI는 수락된 귓속말 또는 NPC가 있는 관계방 참여 시 자동으로 연결하며 최초 브라우저 권한은 정상 요청한다. 상세 연결/재연결/종료 정책은 [자동 음성 대화 안내](npc-conversation.md)를 따른다.

## 파일과 캐시

`public/audio/npcs/catalog.json`은 `privateSpeechMode:normal-conversation`과 각 대사의 `mode:normal`을 명시한다. 모든 후보가 개인 통화용 대사 두 개를 포함한다. 예전 속삭임 전용 카탈로그는 재생하지 않으며, 목록을 재검증하고 음원 SHA를 URL 쿼리에 붙여 이전 ASMR 음원이 캐시에서 다시 나오지 않게 한다.

AAC-LC 모노 24kHz/48kbps 음원을 공통 -23LUFS 목표로 정규화한다. 이는 청취 음량 보정이며 목소리 변조가 아니다. 필요한 한 파일만 불러오고 모델 가중치·MLX·ONNX·실시간 추론은 웹에 포함하지 않는다. 유료 API·키·구독·사용량 과금은 없다. 사전 합성 대사는 재배포하며, 로컬 AI 답변은 사용자의 컴퓨터에서 임시로 합성한다.

## 코드와 라이선스

| 파일 | 역할 |
| --- | --- |
| `npc-voice-state.js` | 성별/연령 조건·균형 무작위·NPC별 고정 저장·상황별 대사 |
| `npc-voice.js` | 사전 합성/로컬 AI의 한 오디오 출력·대기/취소/재시도·내부 재생 이벤트 |
| `whisper.js`, `central-meetings.js` | 실제 수락/참여 상태와 즉시 중단 연결 |
| `tools/npc-voice/spec.json` | 한국어 원문과 목표 음색 프롬프트 |
| `generate.py`, `catalog.py`, `encode.py` | 일반 발성 합성·검사/해시 목록·압축/청취 음량 보정 |

[Qwen3-TTS 코드](https://github.com/QwenLM/Qwen3-TTS)와 [원본 VoiceDesign 가중치](https://huggingface.co/Qwen/Qwen3-TTS-12Hz-1.7B-VoiceDesign)는 Apache-2.0이다. [MLX VoiceDesign](https://huggingface.co/mlx-community/Qwen3-TTS-12Hz-1.7B-VoiceDesign-4bit) 및 [Base](https://huggingface.co/mlx-community/Qwen3-TTS-12Hz-0.6B-Base-4bit)의 모델 카드도 Apache-2.0이며 정확한 리비전은 catalog에 보관한다. [MLX Audio](https://github.com/Neywa-Labs/mlx-audio)는 MIT이고 로컬 생성 도구에만 사용한다. 라이선스 원문/출처는 `public/audio/npcs/`에 있다. 모든 기준 음성은 가상의 합성 화자이며 타인의 실제 녹음을 복제하지 않는다.

## 페이지 종료와 음성 정리

음성 시스템이 직접 `beforeunload`, `pagehide`, 페이지 숨김, 포커스 상실, `freeze`를 감시한다. 렌더 프레임이나 자막 정리보다 먼저 오디오를 음소거·정지하고 src를 제거해 로딩/출력을 해제한다. 대기 대사·재시도·문맥·남은 목록 요청도 취소한다. 일반 페이지 종료는 리스너까지 영구 해제하며 종료된 인스턴스는 재생할 수 없다.

브라우저가 페이지를 BFCache에 보관하거나 복원해도 무음 차단 상태를 유지한다. 다시 보이는 페이지에서 사용자가 클릭/키 입력을 하고 유효한 대화 조건이 남아 있어야 재개한다. 늦게 끝나는 목록 요청·play promise·playing 이벤트는 이전 음성을 복구하지 못한다. `node scripts/check-browser-voice-lifecycle.mjs`는 실제 음원 재생 중 페이지 이동/탭 종료와 복원 차단을 검사한다. 합성한 BFCache 이벤트 검사와 실제 탭 닫기는 결과에서 구분한다.

## 로컬 재생성

Apple Silicon/Python 3.11 이상에서 분리된 가상환경을 사용한다.

```sh
python3 -m venv /private/tmp/neary-tts-venv
/private/tmp/neary-tts-venv/bin/pip install -r tools/npc-voice/requirements.txt
/private/tmp/neary-tts-venv/bin/python tools/npc-voice/download.py --models /private/tmp/neary-tts-models
/private/tmp/neary-tts-venv/bin/python tools/npc-voice/generate.py \
  --models /private/tmp/neary-tts-models --work /private/tmp/neary-tts-audio
```

개인 통화 대사만 일반 발성으로 다시 만들 때:

```sh
/private/tmp/neary-tts-venv/bin/python tools/npc-voice/generate.py \
  --models /private/tmp/neary-tts-models --work /private/tmp/neary-tts-audio \
  --phase clips --lines whisper-hello whisper-chat --force
```

파일명/상태 이름의 `whisper`는 기능 식별자이며 속삭이는 발성을 뜻하지 않는다. 사전 대사는 `normal.wav` 기준으로, 동적 답변은 해당 NPC의 기존 일반 인사 음원을 기준으로 합성한다. 무음·비정상/지나치게 긴 결과는 거부하고, 목록/파일 해시와 실제 브라우저의 재생/중단/자막 미생성을 검사한다. 정밀한 연령/감정과 자연스러움은 최종 청취 검수가 필요하다.

자동 음성 점검은 `bash scripts/start-browser-qa.sh`의 `--mute-audio` 전용 Chrome을 사용한다. HTMLAudio 재생/정지 이벤트는 검증하되 사용자 스피커에는 점검 음원을 출력하지 않는다. 공통 CDP helper에서 실행 인자를 검사하며 종료 후 전용 브라우저도 닫는다.
