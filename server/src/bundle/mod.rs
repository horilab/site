//! 묶음 읽기와 꼴 검사. 올리기 전 검사(`site check <폴더>`)와 서버가 같은 코드를 쓴다.
//!
//! 묶음은 폴더 하나이고 갈래가 셋이다: 조립 가이드([`guide`]), 메인에 세우는 로봇([`model`]), 전체 지도([`map`]). 폴더 이름이 내용의
//! 지문([`print`])이라 한 번 올린 것은 바뀌지 않는다. 묶음이 놓이는 폴더를 훑어 지금 판을 가리키는 일은 [`shelf`]가
//! 한다. 검사는 처음 걸린 데서 멈추지 않고 틀린 곳을 모두 모아 알린다.

mod fault;
mod file;
pub mod guide;
pub mod map;
pub mod model;
pub mod rule;
pub mod shelf;

pub use fault::Fault;
pub use file::{print, sum};
