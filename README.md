# 안심콜 응급수첩

혈액형, 알레르기, 기저질환, 복용약과 병원·처방 기록을 관리하고 공개용 응급 QR 카드를 만드는 모바일 우선 웹앱입니다.

## 주요 기능

- 이메일 회원가입, 로그인 상태 유지, 로그아웃, 회원 탈퇴
- 응급 의료정보 등록 및 수정
- 병원 방문 기록과 처방약 기록 CRUD
- 로그인 없이 열리는 랜덤 주소 기반 응급 QR 카드
- Firebase Realtime Database 사용자별 데이터 격리
- Firebase 미설정 시 브라우저 로컬 데모 모드
- Vercel 정적 배포 및 환경변수 기반 Firebase 설정

## Firebase 설정

1. Firebase Console에서 프로젝트와 웹 앱을 만듭니다.
2. Authentication > Sign-in method에서 `이메일/비밀번호`를 활성화합니다.
3. Realtime Database를 만들고 위치를 선택합니다.
4. Realtime Database > Rules에 `database.rules.json` 내용을 게시합니다.
5. 웹 앱 설정값을 Vercel 환경변수로 등록합니다. 이름은 `.env.example`을 그대로 사용합니다.

Firebase 웹 설정값은 클라이언트 식별 정보이며 비밀키가 아닙니다. 실제 데이터 보호는 반드시 `database.rules.json` 보안 규칙으로 수행합니다.

## Vercel 배포

1. 이 폴더를 GitHub 저장소에 올립니다.
2. Vercel에서 해당 저장소를 Import합니다.
3. Framework Preset은 `Other`로 두고 Build Command와 Output Directory는 모두 비워둡니다.
4. `.env.example`의 환경변수를 Vercel Project Settings에 등록합니다.
5. 배포 후 Firebase Authentication > Settings > Authorized domains에 Vercel 도메인을 추가합니다.

## GitHub Pages에서 미리보기

1. GitHub 저장소의 `Settings > Pages`로 이동합니다.
2. `Deploy from a branch`를 선택합니다.
3. Branch는 `main`, 폴더는 `/(root)`를 선택하고 저장합니다.
4. 배포가 완료되면 표시되는 `https://아이디.github.io/저장소이름/` 주소로 접속합니다.

GitHub Pages에는 서버 환경변수와 API 기능이 없으므로 데모 모드로 열립니다. Firebase 실데이터 연결은 Vercel 배포 주소에서 작동합니다.

## 로컬 확인

정적 웹 서버로 폴더를 열면 Firebase 설정이 없을 때 자동으로 데모 모드가 됩니다. 배포 주소 뒤에 `?demo=1`을 붙여도 데모 모드를 강제로 사용할 수 있습니다.

## 개인정보 주의

QR 링크를 가진 사람은 공개 응급정보를 로그인 없이 볼 수 있습니다. 주소, 주민등록번호, 상세 연락처 등 응급처치에 불필요한 개인정보는 입력하지 않는 것이 좋습니다.
