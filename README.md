# Semina · 메모장

에버노트 스타일의 개인 메모장. **3-패널 레이아웃**(노트북 → 노트 목록 → 리치 텍스트 에디터)으로 구성되며, 데이터는 [Turso](https://turso.tech)(libSQL)에 저장되고 [Render](https://render.com) Blueprint로 자동 배포됩니다.

## 기능

- 노트북(폴더) 생성 / 삭제
- 노트 작성 / 수정 / 삭제, **자동 저장**
- 리치 텍스트 편집 (제목, 굵게/기울임, 목록, 색상, 인용, 코드블록, 링크) — Quill
- 제목·본문 통합 검색
- 노트 고정(핀)

## 기술 스택

- **백엔드**: Node.js + Express (ESM)
- **DB**: Turso / libSQL (`@libsql/client`)
- **프론트엔드**: 바닐라 JS + Quill 에디터 (CDN)
- **배포**: Render Blueprint (`render.yaml`)

## 로컬 실행

```bash
npm install
npm run dev        # 파일 변경 시 자동 재시작 (node --watch)
# http://localhost:3000
```

`.env` 파일에 다음이 필요합니다 (이미 설정됨, 커밋되지 않음):

```
TURSO_URL=libsql://...turso.io
TURSO_TOKEN=...
```

스키마(`notebooks`, `notes` 테이블)는 서버 부팅 시 자동 생성됩니다.

## 배포 (Render)

1. 이 저장소를 GitHub에 push
2. Render 대시보드 → **New → Blueprint** → 저장소 선택 (`render.yaml` 자동 인식)
3. 환경 변수 `TURSO_URL`, `TURSO_TOKEN` 입력 (보안상 Blueprint에 값이 포함되지 않음)
4. 이후 `git push` 시 자동 재배포 (`autoDeploy: true`)

## API

| Method | Path                  | 설명               |
| ------ | --------------------- | ------------------ |
| GET    | `/api/notebooks`      | 노트북 목록        |
| POST   | `/api/notebooks`      | 노트북 생성        |
| PATCH  | `/api/notebooks/:id`  | 노트북 이름 변경   |
| DELETE | `/api/notebooks/:id`  | 노트북 삭제        |
| GET    | `/api/notes`          | 노트 목록 (`?notebook=&q=`) |
| GET    | `/api/notes/:id`      | 노트 상세          |
| POST   | `/api/notes`          | 노트 생성          |
| PATCH  | `/api/notes/:id`      | 노트 수정          |
| DELETE | `/api/notes/:id`      | 노트 삭제          |
