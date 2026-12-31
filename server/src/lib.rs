//! horilab site의 서버 (docs/decisions/0001-site-build.md).
//!
//! | 모듈 | 맡는 일 |
//! |---|---|
//! | [`types`] | 묶음과 API의 타입. 화면 타입과 검사가 모두 여기서 나온다 |
//! | [`bundle`] | 묶음 읽기와 꼴 검사. 올리기 전 검사(`site check`)도 이 코드다 |
//! | [`work`] | 할 일과 규칙: 완료·메모·답을 적고 알리기, 지금 단계 모으기. 웹과 MCP와 SQL을 모른다 |
//! | [`store`] | 저장. SQL은 여기에만 있다 |
//! | [`live`] | 바뀐 것을 열려 있는 화면에 알리기 |
//! | [`photo`] | 사진에서 그림이 아닌 것(찍은 자리 따위)을 떼기 |
//! | [`who`] | 모든 요청이 지나는 검사 한 곳 |
//! | [`api`], [`mcp`] | 화면의 문과 Claude의 문. 받아서 `work`를 부르고 돌려주기만 한다 |
//! | [`serve`] | 설정을 읽고 위의 것을 엮어 띄우기 |

pub mod api;
pub mod bundle;
pub mod live;
pub mod mcp;
pub mod photo;
pub mod serve;
pub mod store;
pub mod types;
pub mod who;
pub mod work;
