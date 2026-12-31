# site

horilab의 내부 페이지와 그것을 내는 NAS 웹서버의 레포다. 페이지는 셋이다: 메인, 로봇마다의 조립 가이드, 전체 지도. 집 랜과 Tailscale로만 연다. 문서는 한국어로 쓴다.

지금: 메인까지 만들었고 조립 가이드를 만드는 중이다 ([docs/status.md](docs/status.md)).

| 폴더 | 있는 것 |
|---|---|
| [gate/](gate/README.md) | NAS의 정문(nginx). 집 안 이름(`*.home.<도메인>`)의 HTTPS를 받아 이름마다 넘기거나 낸다 |
| `server/` | Rust 서버: 묶음(3D와 단계)의 꼴과 검사. 저장과 화면·Claude의 문은 3단계에 더한다 |
| `web/` | 화면 (React, three.js) |
| `schema/` | 서버 타입에서 뽑은 묶음과 API의 꼴 |
| `tools/` | 구조 검사, 타입 뽑기, 시험용 묶음 만들기, 창 없는 크롬 몰기 |
| `fixtures/` | 시험용 작은 묶음 (상자 다섯, 단계 넷) |

문서
- [CLAUDE.md](CLAUDE.md): 규칙과 자주 쓰는 명령
- [docs/decisions/0001-site-build.md](docs/decisions/0001-site-build.md): 짜임, 경계, 조각 사이의 약속
- [docs/decisions/0002-tech-choices.md](docs/decisions/0002-tech-choices.md): 쓰는 기술과 고른 까닭
- horibot [0052](https://github.com/horilab/horibot/blob/main/docs/decisions/0052-internal-pages.md): 무엇을 어디에서 내는지, 레포에 넣지 않는 것 (IP, MAC, 도메인, 계정 이름, 열쇠, 기기 모델 이름)

로봇의 3D와 단계(묶음)는 그 로봇의 설계 쪽이 만들어 NAS에 올리고, 이 레포에는 넣지 않는다.
