# 지식재산 프롬프트 매니저 (IP Prompt Manager)

특허·실용신안 심사 프롬프트의 관리, 평가, RAG 활용, 실험 및 최적화를 지원하는 웹 애플리케이션입니다. 초기 버전은 1.0.0입니다.

## 설치

Node.js 22 이상과 npm, Git을 준비합니다.

```powershell
git clone https://github.com/teamprotofelix/IP_Prompt_Manager.git
cd IP_Prompt_Manager
npm ci
Copy-Item .env.example .env
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

출력된 임의 문자열을 로컬 .env의 JWT_SECRET에 입력합니다. ADMIN_SETUP_KEY도 별도의 임의 문자열로 설정할 수 있습니다.

| 환경변수 | 설명 |
| --- | --- |
| PORT | Express API 포트 (기본 5174). 변경하면 Vite 프록시 설정도 맞춰야 합니다. |
| JWT_SECRET | 필수. JWT 서명 및 검증용 비밀값. |
| ADMIN_SETUP_KEY | 선택. 지정 시 해당 키로 추가 관리자 가입 가능. |
| DEEPSEEK_API_KEY | LLM 연동에 사용하는 API 키. |
| DEEPSEEK_BASE_URL | LLM API 기본 주소. |
| NODE_ENV | 개발 실행은 development, HTTPS 운영 환경은 production. |
| ALLOWED_HOSTS | 리버스 프록시를 사용할 때 허용할 추가 호스트를 쉼표로 구분하여 지정. |

## 실행

```powershell
npm run dev
```

웹 UI는 http://localhost:3012, API 상태는 http://localhost:5174/api/health 에서 확인합니다. Windows에서는 start.bat로도 실행할 수 있습니다.

```powershell
npm run build
```

빌드 결과는 dist/에 생성됩니다. 기존 개발 서버 방식으로 운영 PC에 배포할 경우 해당 PC의 .env와 server/data/를 보존하고 소스 및 의존성을 갱신한 뒤 start.bat를 실행합니다. Express의 정적 파일 제공 기능을 사용하려면 NODE_ENV=production으로 설정 후 npm start를 실행합니다(HTTPS 환경, 기본 루트는 API 상태 화면).

## 데이터 관리

최초 실행 시 server/data/prompts.db가 자동 생성됩니다. 첫 가입자는 관리자이며 이후 일반 가입자는 관리자 승인이 필요합니다. 운영 데이터베이스, 업로드, RAG 벡터, 비공개 예시 프롬프트와 작업 스크립트는 별도로 관리합니다. 예시 프롬프트 모듈을 제공하지 않아도 기본 기능을 사용할 수 있습니다. 운영 환경에서 기존 예시 자료를 사용하려면 별도로 보관한 server/data/seed-example-prompts.js를 같은 위치에 둡니다. npm의 seed 관련 명령은 비공개 scripts/ 자료가 있는 기존 로컬 환경 전용입니다.

운영 PC에서 갱신하기 전 .env 및 server/data/를 별도 백업합니다. Git으로 소스 변경 사항을 반영하고 기존 데이터와 설정을 유지합니다.

## PR 기반 버전 관리

```powershell
git switch main
git pull --ff-only origin main
git switch -c feature/my-change
# 소스 변경 후 검증
npm run build
git status --short
git add <변경할-소스-경로>
git diff --cached
git commit -m "Describe the change"
git push -u origin feature/my-change
```

GitHub에서 feature 브랜치를 main 대상으로 Pull Request를 생성하고 변경 사항과 공개 가능 여부를 검토한 후 병합합니다. 버전 변경 시 package.json과 package-lock.json을 함께 갱신합니다. 인증정보, 사용자 자료, 운영 DB 및 로컬 작업 기록은 PR에 추가하지 않습니다.
