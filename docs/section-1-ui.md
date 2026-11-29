# Section 1 UI 준비

원본: [Figma Section 1](https://www.figma.com/design/rplcAtbB90tZ2eBFFRsPq6/UI-DESIGN-ZONE?node-id=426-872)

미리보기: [Section 1 화면](https://kkwarchive23.github.io/neary_VR/section-1.html)

상단에서 각 화면을 선택한다. `?present=1`을 붙이면 미리보기 내비게이션을 숨기고 피그마 카드만 볼 수 있다. ‘공간 배경’은 기존 입장 화면의 저장된 블러 이미지를 사용하며 3D 모델을 로드하지 않는다.

| 화면 | 해시 | Figma 노드 | 데스크톱 카드 |
| --- | --- | --- | --- |
| 서버 생성 | `#create-server` | 395:518 | 594×192 |
| 콘텐츠 선택 | `#content` | 409:779 | 642×600 |
| 콘텐츠 선택 상태 | `#content-selected` | 409:859 | 596×600 |
| 공개 범위 | `#visibility` | 409:786 | 594×230 |
| 서버 생성 완료 | `#server-created` | 409:783 | 594×116 |
| 만날 장소 | `#place` | 395:84 | 902×600 |
| 만날 시간 | `#schedule` | 395:110 | 906×600 |
| 작당모의 완료 | `#complete` | 395:161 | 594×600 |

`src/section-1-ui.js`는 기존 entry/space-tutorial 카드·버튼·Wanted Sans 자산을 조합한다. Figma에서 받은 낚시/불멍/장소 썸네일/지도/달력/검색·삭제 아이콘 원본을 사용하며, 중복 다운로드가 같은 해시일 때만 하나로 합쳤다. 원본 노드·크기·SHA-256은 `public/ui/section-1/source.json`에 기록했다. 임시 Figma URL은 런타임에서 사용하지 않는다.

## 추후 연결

```js
import { mountSectionOne } from './section-1-ui.js';

const view = mountSectionOne(container, {
  view: 'content',
  nickname: '채영짱',
  onAction(detail) {
    // 추후 공간/서버의 실제 상태에 연결한다.
    // detail: { action, view, content, time }
  },
});

// 닫을 때 이벤트와 DOM 정리
view.dispose();
```

현재는 실제 서버 생성, 공개 범위 저장, 지도 검색/API, 날짜 조회, 약속 저장을 하지 않는다. 지도/달력은 피그마의 정적 자산이며 달력의 2020년과 완료 화면의 2026년 문구도 원본 그대로다. 콘텐츠 카드 선택·시간 선택 표시·선택 장소의 지우기·검색칸 입력만 로컬 UI 상태로 반영한다. 최초 준비 단계에서는 기존 공간에 연결하지 않았다. 이후 변경 사항UI 적용 요청에 따라 관계의 방 설명의 ‘만들기’에서 서버 생성 카드를 열고, ‘네’로 콘텐츠 선택 표시까지 이어지도록 연결했다. 나머지 서버/공개/약속 기능은 계속 UI 준비 상태다.

## 확인

- `VITE_BASE_PATH=/neary_VR/ npm run check`
- 별도 Chrome 디버깅 포트 9223에서 `node scripts/check-browser-section-1.mjs` 실행.
- 카드별 실제 브라우저 치수·폰트/패딩/색·이미지 디코딩과 SVG 원본 크기·피그마 렌더 비교·선택 상태·390px 화면을 검사한다. 피그마 기준 PNG는 로컬 `/private/tmp/neary-section-1-reference/`에만 보관하며 코드/배포 자산으로 사용하지 않는다.

배포용 스타일 순서까지 검사하려면 빌드와 동일한 BASE 설정으로 실행한다.

```sh
VITE_BASE_PATH=/neary_VR/ npm run build
VITE_BASE_PATH=/neary_VR/ npm run preview -- --port 4175
node scripts/check-browser-section-1.mjs http://127.0.0.1:4175/neary_VR/section-1.html
```

새 카드의 레이아웃 규칙은 Section 1 클래스 범위 안에서 공통 스타일보다 우선한다. 공유 CSS의 청크 순서가 달라도 기존 화면과 새 화면이 서로 덮어쓰지 않는다.
