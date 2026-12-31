# CLAUDE.md

site: GitHub 조직 horilab의 내부 페이지(메인, 조립 가이드, 전체 지도)와 그것을 내는 NAS 웹서버의 레포. 문서, 주석, 커밋 글은 한국어로 쓴다.

## 세션을 시작하면

1. [docs/status.md](docs/status.md)를 읽고 어디까지 했고 다음이 무엇인지 본다. 계정이나 대화가 바뀌어도 여기서 이어 간다.
2. [docs/decisions/0001-site-build.md](docs/decisions/0001-site-build.md)에서 할 일에 필요한 절을 읽는다: 조각(1), 자료(2), 경계(3), 묶음의 꼴(4·5), 서버의 문(6), 화면이 지키는 것(7), 속도와 메모리(8).
3. 무엇을 어디에서 내는지와 레포에 넣지 않는 것은 horibot [0052](https://github.com/horilab/horibot/blob/main/docs/decisions/0052-internal-pages.md)다.
4. 작업 방식과 문서 쓰는 법은 horibot의 [CLAUDE.md](https://github.com/horilab/horibot/blob/main/CLAUDE.md)와 [conventions.md](https://github.com/horilab/horibot/blob/main/docs/conventions.md)를 따르고, 다른 것만 아래에 적는다.

## 이 레포만의 규칙

- **단계마다 멈춘다.** 차례와 넘어가는 기준은 status.md에 있다. 한 단계가 끝나면 기준 표와 화면을 보이고, 사용자가 좋다고 한 뒤 다음으로 간다.
- **기준을 낮추지 않는다.** 낮춰야 하면 까닭을 적고 먼저 묻는다. 됐다는 말은 기준 표를 채운 뒤에만 한다.
- **정하지 않은 것은 만들지 않는다.** 필요해지면 까닭을 적고 먼저 묻는다. 시안에서 정한 모습은 그대로 옮긴다.
- **경계는 검사로 지킨다** (0001의 3). 검사를 느슨하게 고치는 것도 먼저 묻는다. 새 폴더나 새 규칙은 0001과 검사(`eslint.config.js`의 `FOLDERS`, `tools/src/structure.ts`)와 그 시험(`tools/test/walls.test.ts`)에 먼저 넣는다.
- **타입은 한 줄기다**: `server/src/types/` → `schema/` → `web/src/contract/`. 뒤의 둘은 손으로 고치지 않고 `corepack pnpm types`로 뽑는다. 꼴을 바꾸면 꼴의 번호를 올리고, 묶음을 만드는 쪽(로봇의 설계 쪽)도 같은 날 맞춘다.
- **넣지 않는 것** (공개 레포다): IP, MAC, 도메인, 계정 이름, 열쇠, 기기 모델 이름, 로봇의 3D와 단계, 사진, 시안과 견주는 그림. 그런 값은 NAS와 PC의 `.env`에만 둔다. 시험은 `fixtures/small/`의 상자 다섯으로 한다.
- NAS에 올리는 일(이름, 컨테이너, MCP 등록)은 시작 전에 허락받는다. 시험은 NAS의 진짜 기록과 사용자의 Claude 설정을 건드리지 않는다.
- 같은 곳에서 두 번 막히면 고침을 덧붙이지 않고 멈춰 다른 길을 낸다.

## 자주 쓰는 명령

- 꾸러미 받기: `corepack pnpm install` (올린 지 일주일이 안 된 판은 받지 않는다). Rust 판은 `rust-toolchain.toml`을 따른다
- 커밋 전 검사. 문서만 바꿨으면 돌리지 않는다. 돌린 것은 모두 통과해야 커밋한다
  - Rust(`server/`, `Cargo.*`, `schema/`, `fixtures/`)를 바꿨으면: `cargo fmt --check`, `cargo clippy --all-targets -- -D warnings`, `cargo test`
  - 화면이나 도구를 바꿨으면: `corepack pnpm format:check`, `corepack pnpm lint`, `corepack pnpm typecheck`, `corepack pnpm test`
- 정의 파일과 화면 타입 다시 뽑기: `corepack pnpm types`
- 시험용 작은 묶음 다시 만들기: `corepack pnpm small`
- 묶음 검사와 지문: `cargo run --release -- check <폴더> [--before <앞 판>]`, `cargo run --release -- print <폴더>`
- 화면 띄우기: `corepack pnpm dev` (http://127.0.0.1:5180). 묶음은 환경 변수 `SITE_BUNDLES`의 폴더에서 읽고, 없으면 `build/bundles`에서 읽는다
