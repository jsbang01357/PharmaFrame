# 작업 목록 (ToDo)

## v2 전환 (Cloudflare Workers) — 2026-12-22

- [x] 레거시 Streamlit 앱을 `legacy/streamlit/`으로 이동 (대조군으로 보존)
- [x] PK 엔진·통계·스케줄 전개를 TypeScript Worker로 포팅
- [x] `drugs/*.yaml` → `drugDb.ts` 생성기 작성
- [x] 레거시 Python 엔진 기준 parity fixture 생성 및 테스트 (300 케이스, 1e-9)
- [x] Worker API (`/api/modules`, `/api/drugs`, `/api/simulate`, `/api/missed-dose`)
- [x] React SPA: 시작·시뮬레이션·처치/수술·안전성·리포트/데이터·FAQ
- [x] 프로젝트 JSON / ICS / EMR CSV·JSON / 인쇄용 HTML 리포트 (레거시 형식 호환)
- [x] 브라우저에서 동작 확인 + 레거시 엔진과 지표 대조
- [x] `pharmaframe.jisong.dev` 배포 및 custom domain 연결 (2026-12-22)
- [x] main 병합 (PR #1, squash)

## 이전 작업

- [x] 프로젝트 구조 및 기능 분석
- [x] README.md 초안 작성 및 파일 생성 (한국어)
