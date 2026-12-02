# Health OS

개인 건강 데이터 시스템. 설계: Claude 프로젝트 문서 `건강데이터-시스템-설계서-v1`.

- DB: Google Sheet `Health OS DB` (id `1JL2864DexvgyqlJl7y9oiX-VvqSk7qnnIPRE3Z5cdCc`)
- 서버: `apps-script/Code.gs` (시트에 바인딩된 Apps Script 웹앱, v0.2)
- 앱: `docs/` (GitHub Pages 소스 폴더) (정적 파일, GitHub Pages 등에 올려서 홈 화면에 추가)
- 단축어: `guide/단축어-설정.md`
- 사진: Drive 폴더 `Health OS Photos` (setup 실행 시 생성)

## 0단계: Apps Script 설치
1. Health OS DB 시트 열기 → 확장 프로그램 → Apps Script
2. 기본 `Code.gs` 내용을 지우고 이 저장소의 `apps-script/Code.gs`를 붙여넣고 저장
3. 위쪽 함수 선택에서 `setup` → 실행 → 권한 승인
   - "확인되지 않은 앱" 경고가 나오면: 고급 → (안전하지 않음)으로 이동. 본인이 만든 스크립트라 정상
   - 실행 로그의 `API_TOKEN` 값을 복사해 둠 (시트나 코드에 붙여넣지 말 것)
4. `selfTest` 실행 → 로그에 `"ok":true` 3줄 확인, 시트의 weight / alcohol / daily_auto 탭에 TEST 행 생성 확인
5. 배포 → 새 배포 → 톱니바퀴 → 웹 앱
   - 다음 사용자로서 실행: 나 / 액세스 권한: 모든 사용자
   - 배포 후 나오는 웹 앱 URL (`https://script.google.com/macros/s/.../exec`) 복사
6. 브라우저에서 `웹앱URL?token=토큰&action=ping` 열기 → `{"ok":true,...}` 확인

## API
| action | 탭 | 비고 |
|---|---|---|
| daily_auto | daily_auto | 날짜별 덮어쓰기(빈 값은 기존 값 유지) |
| workout | workouts | |
| weight | weight | |
| alcohol | alcohol | alcohol_g = ml × 도수/100 × 0.789 자동 계산 |
| caffeine | caffeine | |
| condition | condition | 날짜별 덮어쓰기 |
| food | food | `photo_base64` 보내면 Drive에 저장, status=미분석 |
| batch | 여러 탭 | `{items:[{action,data}]}` |

GET: `?token=&action=ping`, `?token=&action=recent&days=30`

## 보안
- 토큰은 Script Properties에만 저장. 코드·저장소에 넣지 않음.
- PWA에서는 설정 화면에서 한 번 입력 → 기기 localStorage에 보관.

## 코드 업데이트 시 재배포 (URL 유지)
Apps Script 편집기에 새 Code.gs 붙여넣기 → 저장 → 배포 → **배포 관리** → 기존 배포의 연필(수정) → 버전: **새 버전** → 배포.
"새 배포"를 누르면 URL이 바뀌니 주의.

## PWA 올리기 (GitHub Pages)
1. GitHub에 새 저장소(예: `health-os`) 생성. 토큰은 코드에 없으므로 public이어도 데이터는 노출되지 않지만, 개인 앱이므로 private 권장
   (private 저장소의 Pages는 유료 플랜이 필요할 수 있음 → 이 경우 Cloudflare Pages 무료 사용 가능) ⚠️ 요금 정책은 확인 필요
2. `docs/` (GitHub Pages 소스 폴더) 안의 파일을 저장소 루트에 올림
3. Settings → Pages → Branch: main / root → 저장 → 나오는 주소를 아이폰 Safari로 열기
4. 공유 버튼 → **홈 화면에 추가**
5. 앱 → 설정 탭 → 웹 앱 URL·토큰 입력 → "연결됨" 확인

로컬 확인: `python3 -m http.server 8000 -d docs` 후 http://localhost:8000

## 테스트
`node test/test_api.js` (Apps Script 로직, 가짜 시트로 실행), `node test/test_metrics.js` (점수·트렌드 계산)
