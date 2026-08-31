# FreshBox 모바일 앱형 + OCR 수정 버전

## 이번 수정사항

### 모바일 앱형 UI
- 모바일 우선 카드 디자인
- 4개 하단 네비게이션
- 플로팅 `+` 식재료 등록 버튼
- 모바일 하단 시트 형태의 등록/영수증 화면
- 한 손 사용을 고려한 큰 터치 버튼
- 식재료/임박/영수증/기록 화면을 앱처럼 이동

### OCR 안정화
- 영수증 사진 선택 전 버튼을 눌러도 안내 메시지 표시
- OCR 진행률 및 현재 상태 표시
- Tesseract.js CDN 로딩 실패 시 다른 CDN으로 자동 재시도
- `createWorker()` 실패 시 기존 `recognize()` 방식으로 재시도
- OCR 실행 오류를 화면/팝업으로 명확하게 표시
- 촬영 이미지 자동 축소 + 흑백/대비 전처리
- OCR 결과가 부족하면 직접 입력 화면으로 연결

## OCR이 안 될 때 가장 중요한 점

`index.html`을 더블클릭해서 주소가 `file:///...` 로 시작하면
브라우저가 OCR Worker/WebAssembly 파일 실행을 막는 경우가 있습니다.

### 권장 방법 1: GitHub Pages
GitHub 저장소에 파일을 올린 뒤:

1. Repository → Settings
2. Pages
3. Source → Deploy from a branch
4. Branch → main / root
5. Save
6. 생성된 `https://아이디.github.io/저장소명/` 주소로 접속

이 주소에서 모바일로 영수증 OCR을 테스트하는 것이 가장 안정적입니다.

### 권장 방법 2: PC에서 임시 로컬 서버
Python이 설치되어 있으면 프로젝트 폴더에서:

`python -m http.server 8000`

브라우저에서:

`http://localhost:8000`

으로 접속하세요.

## OCR 사용법
1. 영수증 등록
2. 영수증 사진 촬영/업로드
3. `영수증 인식 시작`
4. 처음에는 Korean/English OCR 데이터를 내려받기 때문에 10~40초 정도 걸릴 수 있음
5. 상품명·가격 확인/수정
6. 소비기한 직접 입력
7. 보관 위치 선택
8. 식재료로 등록

## 비용
Tesseract.js는 브라우저에서 실행되므로 별도 OCR API 요금이 없습니다.
