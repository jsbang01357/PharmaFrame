# 💊 PharmaFrame

환자의 신체·생리 지표와 약물의 약동학(PK) 특성을 결합해 복약 계획과 수술 전후
중단/재개를 시뮬레이션하는 **학술·교육용 개인화 약동학 시뮬레이터**입니다.
의료기기가 아닙니다.

### v2 (현재)

Cloudflare Workers 웹앱. 단일 Worker가 `/api`를 처리하고 정적 자산으로 SPA를 서빙합니다.

- Frontend: `React 18` + `Vite` + `TypeScript` (zustand, recharts, react-router)
- Worker: TypeScript. 약동학 계산, 스케줄 전개, 지표 산출을 모두 Worker에서 처리
- 데이터: 입력값은 브라우저(localStorage)에만 남습니다. Worker는 계산에 필요한
  숫자만 받고 아무것도 저장하지 않습니다.

`legacy/streamlit/`의 Streamlit 구현은 **TypeScript 포팅의 수치 대조군**으로 남아
있습니다. parity 테스트가 두 구현을 상대오차 1e-9로 비교합니다. 전환 과정과 이관 중
고친 것은 [docs/v2_migration.md](docs/v2_migration.md)에 정리했습니다.

---

## 핵심 기능

### 1) 다중 임상 모듈
갑상선(Thyroid), 폐경 후 호르몬 요법(MHRT), 마약성 진통제(Opioids), 항염증제(NSAIDs),
사춘기 유도(Puberty Induction), 심혈관(Cardiovascular). 약물 데이터는 `drugs/*.yaml`이
단일 원본입니다.

### 2) 개인화 보정
연령·체중·신장·체지방률에 더해 **신장 기능(eGFR)** 과 **간 기능(AST/ALT)** 을 반영해
청소율($k_e$)과 분포용적($V_d$)을 실시간 보정합니다.

### 3) 복약 순응도 시뮬레이션
특정 회차를 지연(Delayed)하거나 누락(Missed) 처리해 농도 변화를 확인합니다.
복약 누락 시 **50% 규칙** 가이드를 제공합니다.

### 4) A/B 시나리오 비교
두 스케줄을 동시에 시뮬레이션해 Peak·Trough·Avg·변동폭(Fluctuation Index)을 비교합니다.

### 5) 처치/수술 계획
수술일과 중단·재개 일수를 넣으면 중단 기간 내 투여를 모두 누락 처리하고,
수술 당일 잔류 농도와 재개 후 농도를 보여줍니다.

### 6) 리포트·캘린더·EMR
- 인쇄용 HTML 리포트(브라우저 인쇄로 PDF 저장). 서버로 전송되지 않습니다.
- 복약 일정 iCalendar(.ics) 내보내기
- 오프라인 EMR: 환자 JSON/CSV DB를 브라우저 안에서 병합·내보내기

### 7) 다국어
한국어(KO)·영어(EN).

---

## 설치 및 실행 (v2)

요구 사항: Node.js 20+

```bash
npm install
npm --prefix frontend install
```

로컬 실행 — 프런트를 빌드한 뒤 Worker를 띄웁니다.

```bash
npm run dev
```

프런트만 빠르게 고칠 때는 `npm --prefix frontend run dev`로 Vite 개발 서버(`:5173`)를
쓰면 `/api`가 프록시됩니다.

### 테스트

```bash
npm test        # Worker 단위 + 레거시 Python 구현과의 parity + 파일 입출력
npm run typecheck
```

### 약물 데이터를 고쳤을 때

```bash
npm run gen:drugdb     # drugs/*.yaml -> worker/src/core/drugDb.ts
npm run gen:fixtures   # 레거시 엔진으로 parity fixture 재생성 (numpy, pyyaml 필요)
```

### 배포

```bash
npm run deploy
```

`pharmaframe.jisong.dev`로 배포됩니다.

---

## 레거시 Streamlit 실행

```bash
pip install -r legacy/streamlit/requirements.txt
streamlit run legacy/streamlit/app.py   # 저장소 루트에서 실행 (drugs/*.yaml 경로 기준)
```

---

## 프로젝트 구조

```text
PharmaFrame/
├── drugs/                  # 임상 모듈별 약물 PK 데이터베이스 (YAML, 단일 원본)
├── worker/
│   ├── src/
│   │   ├── index.ts        # Worker 엔트리. /api 라우팅 + 정적 자산 서빙
│   │   └── core/           # pk(약동학), metrics(지표·50% 규칙), schedule(투여 전개), drugDb(생성물)
│   └── tests/              # API 테스트 + 레거시 Python 구현과의 parity 테스트
├── frontend/
│   └── src/
│       ├── pages/          # 시작/시뮬레이션/처치·수술/안전성/리포트/FAQ
│       ├── components/     # 레이아웃, PK 차트
│       ├── store/          # zustand 프로젝트 상태 (localStorage)
│       ├── utils/          # 프로젝트 JSON·ICS·EMR·리포트 HTML
│       └── i18n.ts         # KO/EN 문구
├── scripts/                # drugDb.ts / fixtures.json 생성기
├── legacy/streamlit/       # 기존 Streamlit 앱 (대조군)
├── docs/v2_migration.md    # 전환 기록
└── wrangler.jsonc          # Cloudflare Workers 설정
```

---

## 약동학 모델링

### 1. Bateman 식 기반 흡수-소실 모델

$$C(t) = \frac{D \cdot F \cdot \text{EsterFactor} \cdot k_a}{V_d \cdot (k_a - k_e)} \left( e^{-k_e t} - e^{-k_a t} \right)$$

### 2. Newton-Raphson으로 $k_a$ 역산

YAML에는 $t_{max}$만 있으므로 아래 관계식을 수치적으로 풀어 $k_a$를 구합니다.

$$t_{\text{max}} = \frac{\ln(k_a) - \ln(k_e)}{k_a - k_e}$$

1구획 모델이 낼 수 있는 가장 늦은 피크는 $1/k_e$입니다. 약물 데이터가 그보다 늦은
$t_{max}$를 요구하면(현재 Aspirin 하나) $k_a = k_e + 0.01$로 고정합니다
([docs/v2_migration.md](docs/v2_migration.md) 참고).

### 3. 임상 지표 연동 보정

- **신장**: `renal_elimination_fraction`에 비례해 eGFR 90 기준으로 $k_e$ 보정
- **간**: `hepatic_elimination_fraction`에 비례해 AST/ALT 40 초과분만큼 대사율 최대 50% 감소
- **분포용적**: BMI와 체지방률 기준(22.0)으로 지용성/수용성 분포 보정

---

## 면책 조항

1. 산출되는 농도 추이는 문헌 기반 모델링 결과로, 유전적 요인·대사 속도 차이·병용 약물
   상호작용에 따라 실제 혈중 농도와 크게 다를 수 있습니다.
2. 본 시뮬레이터는 **의료기기가 아니며, 임상적 진단이나 약물 처방 조정을 대체할 수
   없습니다**. 복용 일정이나 용량을 바꿀 때는 반드시 전문의 또는 약사와 상담하십시오.

## 라이선스

MIT License
