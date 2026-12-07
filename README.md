# site

horilab의 내부 페이지(구조 지도, 작업 안내)와 그 페이지를 내는 NAS 웹서버를 두는 공용 레포다. 정한 것은 horibot [0052](https://github.com/horilab/horibot/blob/main/docs/decisions/0052-internal-pages.md)에 있고, 여기에는 옮기지 않는다. 문서는 한국어로 쓴다.

- [gate/](gate/README.md): NAS의 정문(nginx). 집 안 이름(`*.home.<도메인>`)의 HTTPS를 받아 이름마다 넘기거나 낸다. 지금은 CVAT 하나를 집 PC로 넘긴다.
- 구조 지도와 작업 안내는 0052의 만드는 순서대로 옮겨 온다.
- 레포에 넣지 않는 것: IP, MAC, 도메인, 계정 이름, 열쇠, 기기 모델 이름 (0052의 9). 그런 값은 NAS의 `.env`에만 둔다.
