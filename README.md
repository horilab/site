# site

horilab의 내부 페이지와 그것을 내는 NAS 웹서버의 레포다. 페이지는 셋이다: 메인, 로봇마다의 조립 가이드, 전체 지도. 집 랜과 Tailscale로만 연다. 문서는 한국어로 쓴다.

어디까지 했는지는 [docs/status.md](docs/status.md)에 있다.

| 폴더 | 있는 것 |
|---|---|
| [nas/](nas/README.md) | NAS에서 도는 것 전부의 compose: 정문(Caddy), 저장 서버, PostgreSQL, 백업. 올리고 되살리는 법 |
| `server/` | Rust 서버: 묶음(3D와 단계)의 꼴과 검사, 저장, 화면의 문(`/api`)과 Claude의 문(`/mcp`) |
| `web/` | 화면 (React, three.js) |
| `schema/` | 서버 타입에서 뽑은 묶음과 API의 꼴 |
| `tools/` | 설계와 코드를 따라가며 새로 만들고 올리기 (`src/follow.ts`), 전체 지도 그리기 (`src/map/`), 단계마다 정지 그림 찍기, 구조 검사, 타입 뽑기, 창 없는 크롬 몰기, NAS의 짜임을 이 PC에 띄워 보기 |
| `map/` | 전체 지도의 땅: 그리는 레포와 기기의 자리. 무엇이 어디서 도는지는 레포마다의 `docs/architecture.toml`에 있다 |
| `fixtures/` | 시험용 작은 묶음 (상자 다섯의 단계 넷, 작은 레포 둘의 지도) |

문서
- [CLAUDE.md](CLAUDE.md): 규칙과 자주 쓰는 명령
- [docs/decisions/0001-site-build.md](docs/decisions/0001-site-build.md): 짜임, 경계, 조각 사이의 약속
- [docs/decisions/0002-tech-choices.md](docs/decisions/0002-tech-choices.md): 쓰는 기술과 고른 까닭
- horibot [0052](https://github.com/horilab/horibot/blob/main/docs/decisions/0052-internal-pages.md): 무엇을 어디에서 내는지, 레포에 넣지 않는 것 (IP, MAC, 도메인, 계정 이름, 열쇠, 기기 모델 이름)

로봇의 3D와 단계(묶음)는 그 로봇의 설계 쪽이 만들고 이 레포의 도구가 NAS에 올린다. 이 레포에는 넣지 않는다.

## 로봇의 조립 가이드를 더하는 법

이 레포의 코드는 고치지 않는다. 그 로봇의 설계 쪽에서 셋을 한다.

1. 묶음(`guide.json`, `parts.glb`)을 만드는 프로그램을 쓴다. 꼴은 [0001](docs/decisions/0001-site-build.md)의 4와 5, [schema/guide.json](schema/guide.json)이다. 본보기는 시험용 상자 팔을 만드는 [tools/src/small.ts](tools/src/small.ts)와 모양을 쓰는 [tools/src/glb.ts](tools/src/glb.ts)이고, 만든 것은 `cargo run --release -- check <폴더>`로 본다.
2. 그 프로그램이 `look`과 `make`에 답하게 한다. 부르는 법은 [tools/src/follow.ts](tools/src/follow.ts) 맨 위에 있다. 자리의 이름은 `<로봇>/<가이드>`이고, 로봇의 이름은 메인의 3D(`<로봇>/model`)와 같게 한다.
3. 집 PC의 `~/horilab-site.env`에 `SITE_DESIGN_<로봇>=<프로그램과 인자>` 한 줄을 적는다. 그다음부터는 설계를 고칠 때마다 저절로 만들고, 검사하고, 올린다.
