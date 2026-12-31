//! 저장 서버를 문에서 문까지 시험한다: 진짜 PostgreSQL에 붙은 서버에 요청을 넣고, 화면의 문(`/api`)과 Claude의
//! 문(`/mcp`)이 같은 것을 같은 규칙으로 보이는지 본다 (docs/decisions/0001-site-build.md의 14).
//!
//! Docker가 떠 있어야 한다. 데이터베이스는 시험마다 새로 만든다.

mod database;
mod doors;
mod live;
mod photo;
mod rules;
mod who;
