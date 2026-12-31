//! horilab site의 서버 (docs/decisions/0001-site-build.md).
//!
//! | 모듈 | 맡는 일 |
//! |---|---|
//! | [`types`] | 묶음과 API의 타입. 화면 타입과 검사가 모두 여기서 나온다 |
//! | [`bundle`] | 묶음 읽기와 꼴 검사. 올리기 전 검사(`site check`)도 이 코드다 |
//!
//! 저장(`store`), 알리기(`live`), 문(`api`, `mcp`)은 3단계에서 더한다.

pub mod bundle;
pub mod types;
