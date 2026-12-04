# NPC 한국어 음성

이 프로젝트는 Vite/Three.js/WebXR와 GitHub Pages로 배포되는 정적 웹이다. 실제 다중 접속 서버·마이크 통화·음성 대화용 LLM은 없다. `whisper.js`는 로컬 NPC의 신청/수락/종료, `central-meetings.js`는 참여한 방과 콘텐츠 진행, `playable-activity-state.js`는 게임 상태를 관리한다. 기존 NPC에는 성별/연령 또는 독립적인 대사 목록이 없었다. 새 시스템은 이 상태에 맞는 짧은 한국어 대사만 추가한다. 사용자 말을 인식해 자유 대답하는 기능은 아니다.

## 구성

- `tools/npc-voice/spec.json`: 한국어 대사 원문, 목표 성별/연령, 두 가지 음색 프롬프트. 20·30·40·50·60대 × 남녀 × 2종 = 20개 후보다.
- `tools/npc-voice/generate.py`: 로컬 Apple Silicon의 MLX에서 합성한다. VoiceDesign으로 가상의 화자 기준 음성을 만들고 Base 모델로 일관된 대사를 생성한다. 타인의 실제 목소리를 복제하지 않는다.
- `public/audio/npcs/catalog.json`: 일반 대사가 완성된 후보/대사/파일 해시/원본 모델 버전과 실제 속삭임의 개별 지원 여부. 음원은 청취 음량을 -23LUFS 목표로 정규화한 AAC-LC 24kHz 모노 48kbps M4A이며 브라우저에서 필요한 한 파일만 불러온다.
- `npc-voice-state.js`: NPC 식별자에 대한 조건부/균형 무작위 배정, 기기 저장, 대사 트리거.
- `npc-voice.js`: 한 개의 로컬 오디오 출력, 짧은 대기열, 유효 기간/중단/실패 처리. 외부 TTS 호출과 브라우저 `speechSynthesis`를 사용하지 않는다.

첫 배정은 `neary.npc-voices.v1`에 NPC ID와 음성 ID만 저장한다. 해당 기기의 다음 접속에도 같은 후보를 사용한다. 저장 제한 시 현재 접속 메모리에서만 유지하며 진단의 `persisted:false`로 구분한다. NPC의 선택적 `gender`·`ageGroup` 또는 `age`가 있으면 조건에 맞는 후보만 사용하고, 둘 다 없으면 전체 후보에서 배정한다. 같은 조건 안에서 가장 적게 사용된 음색을 무작위로 골라 편중을 줄인다. 처음 귓속말을 시작하는 NPC는 조건에 맞는 실제 속삭임 지원 후보에서 배정한다. 이미 고정된 음색이 속삭임 미지원이라면 목소리를 바꾸지 않고 무음/`unsupported` 진단을 유지한다. 이 기록은 다른 기기와 동기화되지 않는다.

## 활성 범위

수락된 귓속말의 상대 NPC 또는 사용자가 실제 참여해 콘텐츠를 진행하는 관계방 NPC만 발화한다. 신청/구경/주변 보행/빈 방에서는 소리가 없다. 귓속말은 현재 기기의 로컬 출력으로만 재생하며 공유 장면 스피커나 통신 채널에 방송하지 않는다. 실제 다중 접속의 수신자 권한 관리는 서버 도입 시 별도 연결이 필요하다.

카드는 참여·판정, 낚시는 참여·입질·성공/실패, 불멍은 참여·불 세기에 반응한다. 귓속말은 인사와 한 번의 대화 유도 문장만 말하며 반복 루프로 떠들지 않는다. 관계방 종료/퇴장, 귓속말 종료, 페이지 숨김/포커스 상실, 공용 작당모의 선택 중에는 오디오와 대기열을 끊는다. 공용 선택에서 돌아오면 해당 맥락에서 다시 시작한다. 완료된 카드게임에는 계속 발화하지 않는다.

자막은 실제 오디오 `playing` 이벤트부터 같은 원문을 표시하고 종료/취소 시 즉시 지운다. 관계방은 기존 하단 `.play-feedback`를 사용하고 원래 진행 메시지로 복원한다. 귓속말에는 기존 카드의 치수/디자인을 유지한 채 작은 하단 대사 자막만 표시한다. XR에서는 기존 패널 위치 함수로 시선 하단에 동일 원문을 표시한다. 물리 헤드셋 및 실제 스피커 청취 검수는 별도다.

## 모델·라이선스 검토

| 후보 | 공식 근거와 판단 |
| --- | --- |
| Qwen3-TTS | [코드](https://github.com/QwenLM/Qwen3-TTS)와 [VoiceDesign 원본 가중치](https://huggingface.co/Qwen/Qwen3-TTS-12Hz-1.7B-VoiceDesign)는 Apache-2.0. 한국어·자연어 음색/운율 설계 및 기준 음성 재사용을 지원해 선택했다. 실제 속삭임 및 연령별 정밀 제어를 공식적으로 모두 보장하는 모델은 아니므로 결과를 개별 검사한다. 코드와 가중치 라이선스를 각각 확인했다. |
| MLX 변환 | [VoiceDesign 4bit](https://huggingface.co/mlx-community/Qwen3-TTS-12Hz-1.7B-VoiceDesign-4bit), [Base 0.6B 4bit](https://huggingface.co/mlx-community/Qwen3-TTS-12Hz-0.6B-Base-4bit)의 모델 카드도 Apache-2.0. 정확한 리비전은 catalog와 생성 스크립트에 기록했다. |
| MLX Audio | [코드](https://github.com/Neywa-Labs/mlx-audio)는 MIT. 생성 도구의 로컬 의존성이고 웹 런타임에는 포함하지 않는다. |
| Supertonic 3 | [가중치](https://huggingface.co/Supertone/supertonic-3)는 OpenRAIL이며 코드의 MIT와 다르다. 빠른 한국어·고정 화자는 지원하지만 연령·실제 속삭임 제어를 모두 충족한다고 확인할 수 없고, 별도 Voice Builder의 구매가 필요하다는 안내가 있어 이번 요구에는 선택하지 않았다. |

`public/audio/npcs/LICENSE-Qwen3-TTS.txt`에 원문을 보관한다. 유료 API·토큰·계정·정기결제 없이 로컬에서 생성하고 Pages에서 재생한다. 로컬 계산에 필요한 기기 자원은 사용하며, 임의의 새 대사는 재생 도중 합성되지 않는다. 대사를 수정하면 로컬 생성 도구로 음원을 다시 생성해 배포해야 한다.

## 품질과 한계

연령은 프롬프트의 **설계 목표**이며 성별/연령별 실제 사람의 생물학적 나이 인증이나 청감 보증이 아니다. `ageVerified:false`를 유지한다. 같은 기준 음성과 문장 의미/쉼표·마침표를 사용해 말투 차이를 유도하지만, 모든 대사에 대해 감정/호흡이 임의로 완벽하게 제어된다고 설명하지 않는다. 이 버전의 Base 음성 복제 모델에는 지원하지 않는 감정 지시를 몰래 전달하지 않는다.

속삭임은 별도의 무성·ASMR 합성 지시로 생성하며 pitch/rate 변경·일반 대사의 필터·음량 감소로 만들지 않는다. 합성 이후 공통 청취 음량만 정규화하며, 이 보정으로 실제 속삭임의 발성을 흉내내지 않는다. 일반 발성이 남았던 샘플은 제외하고 짧은 프레임의 자기상관으로 유성 비율을 검사한다. **모든 성별·연령 조합에서 속삭임을 구현한 것은 아니다.** 일부 지시에서는 일반 발성으로 되돌아와 검사를 통과하지 못했다. `whisperSupported:false` 후보와 없는 대사는 일반 발성으로 대체하지 않는다. 이 수치는 무성 발성의 참고 검사이며 자연스러움·한국어 발음·화자 동일성을 최종 보증하지 않는다. 청취 검수가 필요하다는 메타데이터를 보존한다. 결측/실패 음성을 OS TTS나 일반 발성으로 몰래 대체하지 않는다.

## 로컬 재생성

Apple Silicon, Python 3.11 이상에서 프로젝트와 분리된 가상환경을 만든다.

```sh
python3 -m venv /private/tmp/neary-tts-venv
/private/tmp/neary-tts-venv/bin/pip install -r tools/npc-voice/requirements.txt
```

Hugging Face의 공개 MLX 모델 두 개를 스크립트에 적힌 리비전으로 로컬 `design/`, `base/` 폴더에 내려받는다. 아래 다운로드 도구를 쓸 수 있다. 두 폴더는 tokenizer/config 파일과 `speech_tokenizer` 하위 가중치를 모두 포함해야 한다. 모델 가중치는 Git이나 `public/`에 넣지 않는다.

```sh
/private/tmp/neary-tts-venv/bin/python tools/npc-voice/download.py --models /private/tmp/neary-tts-models
/private/tmp/neary-tts-venv/bin/python tools/npc-voice/generate.py \
  --models /private/tmp/neary-tts-models \
  --work /private/tmp/neary-tts-audio
```

생성 도구는 일반 대사가 완성된 음색만 catalog에 포함한다. 비정상/짧은 무음/과도하게 긴 음성/무성 발성 실패는 배포 목록에서 제외하고 속삭임의 미지원 여부를 별도로 표시한다. 기존 파일은 재사용하므로 변경한 대사의 기존 생성 파일은 로컬 검수 보관 폴더로 옮긴 뒤 다시 실행한다. 후처리/목록 재생성은 `encode.py --work <작업 폴더>` 또는 `catalog.py --work <작업 폴더>`를 사용한다. 최종 배포 전 해시·대사 수·가중치 미포함과 브라우저의 실제 음성 활성·중단·자막을 확인한다.
