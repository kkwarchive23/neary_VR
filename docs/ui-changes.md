# 변경 사항UI 적용

원본: [Figma 변경 사항UI](https://www.figma.com/design/rplcAtbB90tZ2eBFFRsPq6/UI-DESIGN-ZONE?node-id=427-886)

| 항목 | 원본 노드 | 반영 |
| --- | --- | --- |
| 관계의 방 튜토리얼 01 | 395:67 / 395:68 | 594×218, 새 본문과 ‘관계의 방이 뭐예요?’ 버튼 |
| 관계의 방 튜토리얼 02 | 395:515 / 427:876 | 594×256, 새 두 줄 설명과 만들기/구경하기 |
| 머리 위 닉네임 | 398:732 / 398:734 | 위아래 6px·좌우 24px, 높이 32px·모서리 4px |

Wanted Sans의 기존 제목 600 28/36px, 본문 400 18/26px, 버튼 500 18/26px, 닉네임 500 14/20px와 원본 색상/25px 배경 블러를 사용한다. 아바타 설정의 닉네임 입력칸과 NPC 기본 이름은 바꾸지 않았다.

중앙 첫 진입의 안내는 기존처럼 이동을 막지 않고 5초 후 사라진다. 새 버튼으로 두 번째 설명을 열 수 있으며, 버튼에 키보드 포커스가 있으면 읽기 시간을 잠시 멈춘다. 안내를 넘기고 첫 모듈 입구로 접근해도 같은 설명을 연다. 두 경로는 접속 중 한 번의 공통 안내 이력을 사용해 다시 접근할 때 반복하지 않는다.

두 번째 설명은 선택할 때까지 유지한다. ‘구경하기’ 또는 Esc는 닫고 이동과 캔버스 포커스를 돌려준다. 사용자 선택에 따라 ‘만들기’는 앞서 준비한 서버 생성 UI를 열며 취소하면 설명으로 돌아간다. ‘네’로 준비된 콘텐츠 선택 화면과 선택 상태까지 볼 수 있다. 실제 서버/방을 만들거나 저장하지 않으며 생성 성공 안내도 임의로 표시하지 않는다.

닉네임의 DOM 스타일과 XR용 2배 CanvasTexture(146×64, 모서리 8px, 32:73 화면 비율)를 같이 맞췄다. XR 텍스처 파라미터는 브라우저 개발 장면에서 확인했으며 실제 헤드셋을 테스트한 것은 아니다.

검증 명령:

```sh
VITE_BASE_PATH=/neary_VR/ npm run check
VITE_BASE_PATH=/neary_VR/ npm run preview -- --port 4175
node scripts/check-browser-ui-changes.mjs http://127.0.0.1:4175/neary_VR/
node scripts/check-browser-ui-changes.mjs https://kkwarchive23.github.io/neary_VR/ --browse
```

기본 검사는 실제 공간 이동 후 새 안내 버튼→두 번째 설명→만들기→취소→콘텐츠 UI→Esc를 확인한다. `--browse`는 첫 안내 자동 닫힘 후 실제 가구 입구에서 설명을 열어 구경하기로 종료한다. 두 경우 모두 실제 NPC 이름표와 피그마 기준 렌더, 안내 중복 방지·이동 재개를 검사한다. 기존 `check-browser-meeting-access.mjs`의 `--room-selection`과 `--notice-transitions`는 변경된 안내 흐름 검사로 이어진다.
