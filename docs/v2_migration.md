# v2 전환 기록 — Streamlit → Cloudflare Workers

2026-12-22. AndroFrame v2와 같은 방식으로 옮겼다. 서버에서 돌던 Python을
전부 TypeScript Worker로 포팅하고, React SPA를 같은 Worker가 정적 자산으로
서빙한다. 서버 비용 0, 환자 데이터는 서버에 남지 않는다.

## 구조

| 전 | 후 |
|---|---|
| Streamlit 앱 (`app.py` + `ui/`) | React 18 + Vite SPA (`frontend/`) |
| `core/pk_engine.py` | `worker/src/core/pk.ts` |
| `utils/utils.py` (통계·50% 규칙) | `worker/src/core/metrics.ts` |
| `ui/simulation_tab.py`의 이벤트 생성 | `worker/src/core/schedule.ts` |
| `drugs/*.yaml` 런타임 로드 | `drugs/*.yaml` → `scripts/gen_drugdb.py` → `worker/src/core/drugDb.ts` |
| ReportLab PDF | 브라우저 인쇄용 HTML 리포트 (`frontend/src/utils/reportHtmlFile.ts`) |
| `st.session_state` | zustand + localStorage |
| Plotly | recharts |

레거시 Streamlit 앱은 `legacy/streamlit/`에 그대로 두었다. 지우지 않은 이유는
**parity 테스트의 대조군**이기 때문이다. `scripts/gen_fixtures.py`가 Python
엔진으로 300개 시뮬레이션 케이스를 돌려 `worker/tests/fixtures.json`을 만들고,
`worker/tests/parity.test.ts`가 TypeScript 포팅 결과를 상대오차 1e-9로 비교한다.
약물 YAML을 고치면 `npm run gen:drugdb && npm run gen:fixtures`를 다시 돌린다.

## 이관하면서 고친 것

### 1. 도달 불가능한 t_max (Aspirin) — 유일한 의도적 수치 차이

1구획 모델에서 최고 농도 도달 시간은 `1/ke`를 넘을 수 없다. 그런데 Aspirin
데이터는 반감기 0.3시간(ke = 2.31)에 t_max 1시간을 요구한다(`t_max · ke = 2.31`).
Python 엔진은 이 경우 Newton 반복이 해 없이 진행되다가 마지막 `ka <= ke` 가드에
걸리는데, 부동소수점 반올림에 따라 `ke + 0.01`이 되기도 하고 `ke`와 1e-12 차이인
값이 되기도 했다. 후자가 되면 Bateman 계수의 분모가 ~1e-12이라 농도 곡선에 수십 %의
수치 잡음이 실린다.

포팅본은 `t_peak · ke >= 1`이면 반복에 들어가기 전에 `ke + 0.01`로 고정한다
(`worker/src/core/pk.ts`). 즉 모델이 낼 수 있는 가장 늦은 피크로 대체한다.
Aspirin 케이스는 parity 비교에서 제외하고, 대신 곡선이 상승 후 단조 감소하는지,
중첩이 선형인지(1e-9)를 따로 검증한다. FAQ에도 이 내용을 적어 두었다.

### 2. 중단 기간 처리 위치

`ui/procedure_tab.py`는 조회 기간(`sim_duration`)만큼만 돌면서 중단 구간의 회차를
`missed`로 표시한 뒤, 실제 계산은 더 긴 창(`resume + 30일`)으로 했다. 조회 기간을
넘는 투여는 중단 처리가 되지 않았다. Worker는 중단을 회차 번호가 아니라 **시각**
기준(`cessation.stop_day ≤ t < resume_day`)으로 판정하므로 계산 창 전체에 일관되게
적용된다.

### 3. ICS에 남아 있던 EstroFrame 흔적

레거시 `generate_ics`는 UID를 `@estroframe.app`으로 쓰고 설명에
"EstroFrame Reminder"를 넣었으며, 용량 단위를 무조건 `mg`로 붙였다. PharmaFrame은
모듈에 따라 mcg·mg가 섞이므로 단위를 붙이지 않고 UID도 `@pharmaframe.app`으로 바꿨다.

### 4. PDF → 인쇄용 HTML

ReportLab은 Workers에서 돌지 않는다. 리포트를 브라우저에서 만들기 때문에 프로필,
스케줄, 검사 수치가 서버로 나가지 않는 이점도 같이 생겼다. 곡선은 인라인 SVG라
파일 하나로 완결된다. 사용자가 ⌘P/Ctrl+P로 PDF 저장한다. 나눔고딕 폰트를
내려받던 코드도 함께 사라졌다.

### 5. EMR 오프라인 모드

레거시는 호스트 IP로 오프라인 여부를 추정해 EMR 탭을 켰다. 브라우저에서는 그 구분이
의미가 없고, 어차피 모든 처리가 로컬이므로 EMR 기능을 리포트 탭에 항상 노출한다.
환자 DB는 메모리에만 두고(새로고침하면 사라짐) JSON/CSV로 내보낸다. 레거시
`DB_1.0` JSON과 CSV(엑셀용 BOM 포함) 형식을 그대로 읽고 쓴다.

## 호환성

- 레거시 Streamlit에서 내보낸 프로젝트 JSON을 그대로 불러온다. v2가 추가한 키는
  `pharmaframe_v2`(모듈·시작일·투여 예외·수술 계획) 하나뿐이고, 레거시는 모르는 키를
  무시한다.
- 레거시 EMR CSV/JSON DB도 그대로 읽는다. 회귀 테스트 fixture
  (`frontend/src/utils/__fixtures__/`)는 레거시 내보내기 형식으로 만들어 두었다.

## 검증

```bash
npm test        # 441개: parity 300 + 엔진 보정/ka 역산 + Worker API + 파일 입출력
npm run typecheck
```

브라우저 확인(2026-12-22): Levothyroxine 10 / 1일, 기본 프로필(50세·65kg·165cm)에서
UI가 보여준 peak 8.330 / trough 7.606 / avg 7.980 / fluctuation 9.067%가 레거시
Python 엔진 계산값과 소수점까지 일치했다.
