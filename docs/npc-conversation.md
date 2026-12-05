# 무료 로컬 NPC 음성 대화

Apple Silicon Mac에서 한국어 음성 인식, 답변 생성, NPC 목소리 합성을 모두 실행한다. GitHub Pages는 화면과 공간을 배포하고, 무거운 모델은 사용자의 컴퓨터에 둔다. 유료 API·계정 키·구독은 없다. 처음 모델을 내려받은 후 추론은 오프라인으로 실행된다.

## 이 컴퓨터에서 사용

프로젝트 폴더의 터미널에서 최초 한 번:

```sh
npm ci
npm run npc:setup
```

그다음 실행할 때마다:

```sh
npm run npc:start
```

[기존 웹사이트](https://kkwarchive23.github.io/neary_VR/)를 그대로 연다. AI 모델 준비 완료 후 NPC 귓속말을 수락하고 **하단 통화 아이콘**을 눌러 권한을 허용한다. 하단 마이크/로컬 안내 바와 로컬 공간 이동 링크는 귓속말에 표시하지 않는다. 마이크가 꺼져 있으면 Figma 왼쪽 켜기 디자인, 켜져 있으면 오른쪽 끄기 디자인으로 하나씩 교체한다. 말이 끝나고 약 0.85초 조용해지면 답변을 만든다. NPC가 말하는 동안 입력 녹음을 중단해 자신의 답변을 다시 인식하지 않는다. 마이크 끄기·통화 종료·퇴장·작당모의·페이지 숨김·포커스 이탈·사이트 종료에서 마이크 트랙과 재생을 정리한다. 다시 시작할 때는 마이크 버튼을 직접 누른다.

실행 중인 터미널에서 Ctrl+C를 누르면 AI 프로그램도 종료된다. 서버는 마이크나 스피커를 직접 열지 않는다.

웹과 XR 모두 원본 Figma 통화 SVG를 적용한 120×104px 버튼과 72px 아이콘을 사용하고 대화 자막은 생성하지 않는다. XR의 같은 아이콘은 컨트롤러 광선으로 선택한다. 실제 헤드셋/물리 마이크의 인식·권한·청감 검수는 별도다.

## GitHub 배포 주소와 로컬 접속

배포 주소에서 `http://127.0.0.1:8787`의 AI 실행기에 직접 연결하며 페이지를 로컬 주소로 이동하지 않는다. 그 주소는 방문자 자신의 컴퓨터이므로 이 Mac의 AI가 다른 방문자에게 자동 제공되지는 않는다. Chrome의 [로컬/루프백 네트워크 접근 권한](https://developer.chrome.com/docs/modern-web-guidance/guides/security/local-network-access)과 마이크 권한을 허용한다. 요청은 명시적인 마이크 클릭에서만 시작하고 `targetAddressSpace: 'loopback'`을 지정한다. 차단 시 통화 아이콘의 title/aria 상태로 오류 설명과 재시도를 제공하며 사이트 권한을 허용한 뒤 다시 누른다. 보안 기능을 끄거나 원격 웹페이지를 자동으로 로컬 페이지로 보내지 않는다. AI 실행기 없이 다른 사람도 바로 사용하려면 별도 AI 서버가 필요하며, 정적 GitHub Pages가 이 모델을 서버에서 실행하는 것은 아니다.

이 실행기는 Apple Silicon용 MLX를 사용하며 Windows·Intel Mac의 실행기는 제공하지 않는다. 모델 3개는 약 4.5GB이고 최초 설치는 Python 패키지와 다운로드 캐시를 포함해 더 많은 디스크가 필요하다. 권장 메모리는 16GB 이상이며, 답변 대기 시간과 품질은 기기·발화 길이에 따라 달라진다. 설치 경로는 `.local-npc-ai/`로 Git/배포에서 제외된다.

다른 설치 경로를 사용한다면:

```sh
NEARY_AI_PYTHON=/path/to/venv/bin/python \
NEARY_AI_MODELS=/path/to/models npm run npc:start
```

`VITE_NPC_AI_URL`은 선택적인 빌드 설정이며 루프백 주소만 허용한다. 기본 포트 8787을 사용한다.

## 구현과 데이터

- `src/npc-conversation.js`: 명시적 마이크 활성화, 음성 구간 녹음, 단일 요청, 응답 재생 연결, 세대 토큰/취소, 웹/XR 마이크 제어.
- `src/npc-voice.js`: 기존 한 오디오 출력에 로컬 AI 응답을 추가한다. NPC별 저장된 음색 ID를 사용하고, 실시간 대화 중에는 사전 작성 대사를 끼워 넣지 않는다.
- `tools/npc-conversation/server.py`: 루프백 HTTP·정적 공간 제공, 한국어 인식 → 짧은 문맥 기반 답변 → 기존 NPC 기준 음성으로 합성. 하나의 추론 작업만 실행한다.
- `models.json`: 고정 모델 리비전·출처·라이선스. 브라우저로 모델을 내려보내지 않는다.

사용자 오디오는 브라우저에서 말하는 구간만 녹음해 이 컴퓨터의 AI로 전송한다. 대화는 현재 세션의 최근 4회 왕복을 메모리에 보관하고 종료 시 버린다. 녹음과 합성 작업 파일은 임시 폴더에서 처리 후 제거하며 대사/녹음을 로그나 계정 저장소에 저장하지 않는다. 기존 NPC 목소리 배정 저장값만 유지한다. 장시간 사용하지 않은 세션은 정리하며, 종료 이후 도착한 응답은 재생하지 않는다.

로컬 HTTP는 127.0.0.1에만 바인딩한다. 정확한 Host/Origin 허용 목록, 매 실행 임의 토큰, 요청 크기·발화 길이·세션 수 제한을 사용한다. 외부 인터넷에 서버 포트를 공개하지 않는다. 수락하지 않은 NPC·다른 방·일반 보행에서는 마이크 제어와 추론을 활성화하지 않는다. 자유로운 AI 답변이므로 모든 질문의 정확성을 보장하는 지식 서비스는 아니다.

## 모델·라이선스

| 역할 | 모델/구현 | 라이선스 |
| --- | --- | --- |
| 한국어 음성 인식 | [Whisper small MLX](https://huggingface.co/mlx-community/whisper-small-mlx), [원본 Whisper](https://github.com/openai/whisper/blob/main/LICENSE) | 원본·MLX 변환 코드 MIT. 변환 모델 카드에 별도 라이선스 표기는 없으며 원본과 변환 출처를 명시한다. |
| 답변 생성 | [Qwen3-4B-Instruct-2507 4bit](https://huggingface.co/mlx-community/Qwen3-4B-Instruct-2507-4bit), [MLX LM](https://github.com/ml-explore/mlx-lm) | 가중치 Apache-2.0, MLX LM MIT |
| 음성 합성 | 기존 [Qwen3-TTS Base 0.6B 4bit](https://huggingface.co/mlx-community/Qwen3-TTS-12Hz-0.6B-Base-4bit), [MLX Audio](https://github.com/Neywa-Labs/mlx-audio) | 가중치 Apache-2.0, MLX Audio MIT |

NPC 기준 음성은 기존에 생성한 가상의 합성 화자다. 실제 사람의 녹음을 복제하지 않는다. 기존 남녀·연령별 설계 목표/`ageVerified:false`를 유지한다. 답변의 목소리 연속성은 같은 합성 기준 음원을 이용하며 최종 자연스러움은 직접 청취 검수가 필요하다.

## 검증

`npm run check`에는 가벼운 로컬 API 검사(허용 출처·음색·중복 작업·종료 후 요청 거부)와 기존 음성 수명 주기/공간/콘텐츠 회귀 검사가 포함된다. AI 모델을 CI에서 설치하지 않는다.

실제 모델 검사는 `scripts/check-browser-npc-conversation.mjs <한국어 WAV 파일>`로 수행한다. 이 검사는 사용자의 마이크 대신 합성 한국어 WAV를 브라우저 MediaStream으로 주입하고 실제 녹음·인식·답변·음성 합성/재생을 확인한다. 하단 텍스트 바/이동 링크 없음·상태별 통화 아이콘·권한 거부/수동 재시도·수락만으로는 마이크를 열지 않음·자막 없음·한 출력·퇴장과 페이지 이탈에서 트랙 종료·늦은 응답 차단을 검사한다. `check-browser-public-ai-connection.mjs`는 QA 프로필에서 루프백 권한을 허용하고 실제 HTTPS 배포 주소에서 실행기의 상태·대화 세션 생성/종료를 확인하며 녹음하지 않는다. `bash scripts/start-browser-qa.sh`의 음소거 전용 브라우저만 사용하고 검사 뒤 Browser.close로 종료한다. 실제 사람의 마이크 발화나 헤드셋 검증과 혼동하지 않는다.
