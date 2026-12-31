# CLAUDE.md

site: GitHub 조직 horilab의 내부 페이지(메인, 조립 가이드, 전체 지도)와 그것을 내는 NAS 웹서버의 레포. 문서, 주석, 커밋 글은 한국어로 쓴다.

## 세션을 시작하면

1. [docs/status.md](docs/status.md)를 읽고 어디까지 했고 다음이 무엇인지 본다. 계정이나 대화가 바뀌어도 여기서 이어 간다.
2. [docs/decisions/0001-site-build.md](docs/decisions/0001-site-build.md)에서 할 일에 필요한 절을 읽는다: 조각(1), 자료(2), 경계(3), 묶음의 꼴(4·5), 서버의 문(6), 화면이 지키는 것(7), 속도와 메모리(8).
3. 무엇을 어디에서 내는지와 레포에 넣지 않는 것은 horibot [0052](https://github.com/horilab/horibot/blob/main/docs/decisions/0052-internal-pages.md)다.
4. 작업 방식과 문서 쓰는 법은 horibot의 [CLAUDE.md](https://github.com/horilab/horibot/blob/main/CLAUDE.md)와 [conventions.md](https://github.com/horilab/horibot/blob/main/docs/conventions.md)를 따르고, 다른 것만 아래에 적는다.

## 이 레포만의 규칙

- **묻지 않고 끝까지 만든다** (사용자, 2026-12-31). 어떻게 만들지는 Claude가 정하고, 단계가 끝날 때마다 만든 화면을 보이되 답을 기다리지 않고 다음으로 간다. 사용자는 쓰면서 이상한 곳을 말한다. 먼저 묻는 것은 돈이 드는 일과 이미 정한 것을 뒤집는 일이다.
- **기준을 낮추지 않는다.** 차례와 넘어가는 기준은 status.md에 있다. 낮춰야 하면 까닭을 적고 먼저 묻는다. 됐다는 말은 기준 표를 채운 뒤에만 한다.
- **시안은 출발점이다.** 정한 배치와 쓰는 법은 따르고, 그림은 더 나은 쪽이 있으면 그쪽을 고른다 (0001의 13). 메인은 완성도가, 가이드는 명확함이 먼저다 (0001의 7). 새 기능은 먼저 말하고 좋다고 한 것만 더한다.
- **경계는 검사로 지킨다** (0001의 3). 검사를 느슨하게 고치는 것도 먼저 묻는다. 새 폴더나 새 규칙은 0001과 검사(`eslint.config.js`의 `FOLDERS`, `tools/src/structure.ts`)와 그 시험(`tools/test/walls.test.ts`)에 먼저 넣는다.
- **타입은 한 줄기다**: `server/src/types/` → `schema/` → `web/src/contract/`. 뒤의 둘은 손으로 고치지 않고 `corepack pnpm types`로 뽑는다. 꼴을 바꾸면 꼴의 번호를 올리고, 묶음을 만드는 쪽(로봇의 설계 쪽)도 같은 날 맞춘다.
- **넣지 않는 것** (공개 레포다): IP, MAC, 도메인, 계정 이름, 열쇠, 기기 모델 이름, 로봇의 3D와 단계, 사진, 시안과 견주는 그림. 그런 값은 NAS와 PC의 `.env`에만 둔다. 시험은 `fixtures/small/`의 상자 다섯으로 한다.
- NAS에 올리는 일(이름, 컨테이너, MCP 등록)도 묻지 않고 한다 (사용자, 2026-12-31). 앞뒤로 CVAT와 학습 파이프라인이 도는지 보고, 되돌릴 길을 먼저 마련하고, 끝나면 주소를 알려 사용자가 확인한다. 시험은 NAS의 진짜 기록과 사용자의 Claude 설정을 건드리지 않는다.
- **전체 지도에 손으로 적는 것은 코드에 없는 것뿐이다**: 무엇이 어느 기기에서 도는지, 무엇과 이어지는지, 어떤 흐름을 보일지 (레포마다의 `docs/architecture.toml`). 도는 프로그램을 더하거나 옮기면 같은 커밋에서 고친다. 고치지 않으면 지도에 어긋난 곳으로 나온다.
- 같은 곳에서 두 번 막히면 고침을 덧붙이지 않고 멈춰 다른 길을 낸다.

## 자주 쓰는 명령

- 꾸러미 받기: `corepack pnpm install` (올린 지 일주일이 안 된 판은 받지 않는다). Rust 판은 `rust-toolchain.toml`을 따른다
- 커밋 전 검사. 문서만 바꿨으면 돌리지 않는다. 돌린 것은 모두 통과해야 커밋한다
  - Rust(`server/`, `Cargo.*`, `schema/`, `fixtures/`)를 바꿨으면: `cargo fmt --check`, `cargo clippy --all-targets -- -D warnings`, `cargo test`
  - 화면이나 도구를 바꿨으면: `corepack pnpm format:check`, `corepack pnpm lint`, `corepack pnpm typecheck`, `corepack pnpm test`
  - 서버와 정문의 시험은 Docker가 떠 있어야 한다: 빈 PostgreSQL 하나(`site-test-db`, 30분 뒤 스스로 끝난다)와 정문을 진짜로 띄운다
- NAS에 올리기 전에: `corepack pnpm rehearse` (3분쯤). `nas/`를 이 PC에 똑같이 띄워 쓰고, 끄고, 백업에서 되살려 본다
- 서버의 SQL이나 표를 고친 뒤: `corepack pnpm queries` (빌드가 견줄 것을 `server/.sqlx/`에 다시 뽑는다)
- 정의 파일과 화면 타입 다시 뽑기: `corepack pnpm types`
- 시험용 작은 묶음 다시 만들기: `corepack pnpm small`
- 묶음 검사와 지문: `cargo run --release -- check <폴더> [--before <앞 판>]`, `cargo run --release -- print <폴더>`
- 화면 띄우기: 고치면서 볼 때는 `corepack pnpm dev` (http://127.0.0.1:5180), 만든 화면을 볼 때는 `corepack pnpm build` 뒤 `corepack pnpm preview` (http://127.0.0.1:5181). 속도는 만든 화면으로 잰다. 묶음은 환경 변수 `SITE_BUNDLES`의 폴더에서 읽고, 없으면 `build/bundles`에서 읽는다. 저장 서버에 이으려면 `SITE_SERVER`에 주소를 적는다. 없으면 꺼진 때의 모습이다
- 단계마다 정지 그림 찍기: `node tools/src/stills.ts <선반> <로봇>/<가이드> <나갈 폴더>` (Claude가 폰 사진과 견주는 그림이다)
- 설계와 코드 따라가기: `node tools/src/follow.ts install`이 2분마다 보게 건다 (로그인해 있는 동안, 창 없이). 돌리는 것은 홈 폴더에 따로 받은 `~/site`라 올린 코드만 돌고, 새 코드가 올라오면 스스로 받는다. 기록은 `%LOCALAPPDATA%\horilab\site-follow.log`, 막힌 까닭은 화면과 Claude의 `notes`에도 나온다. 그만 볼 때는 `remove`
- 전체 지도를 고치는 중인 코드로 그려 보기: `node tools/src/map/draw.ts from <빈 폴더> <레포>=<폴더> …` (적지 않은 레포는 GitHub의 것). 어긋난 곳을 한 줄씩 알려 준다. 화면으로 보려면 `<선반>/map/<지문>/`에 놓고 `cargo run -- index <선반>`
- 화면의 시험은 셈만 보는 것(`web/test`)과 진짜 크롬으로 보는 것(`web/e2e`)이 있고 `corepack pnpm test`가 둘 다 돌린다. 크롬은 PC에 깔린 것을 창 없이 쓴다 (다른 자리에 있으면 환경 변수 `CHROME`)
