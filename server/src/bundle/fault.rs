//! 묶음이 막힌 까닭.

use std::fmt;

/// 묶음이 막힌 까닭 하나. `place`는 어디인지를 사람이 읽는 말로 적은 것이다 (예: 단계 'lid-screw', 관절 2)
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Fault {
    // 파일
    Missing {
        file: &'static str,
    },
    TooBig {
        file: &'static str,
        size: u64,
        limit: u64,
    },
    Broken {
        file: &'static str,
        why: String,
    },
    OtherFormat {
        file: &'static str,
        found: u64,
        known: u32,
    },
    // 이름과 값
    BadName {
        what: &'static str,
        name: String,
    },
    Twice {
        what: &'static str,
        name: String,
    },
    BadTime {
        file: &'static str,
        text: String,
    },
    NotUnit {
        place: String,
        what: &'static str,
    },
    NotPositive {
        place: String,
        what: &'static str,
    },
    // 목록과 모양
    NoShape {
        file: &'static str,
        name: String,
    },
    UnknownShape {
        file: &'static str,
        name: String,
    },
    // 단계
    NoSuchPart {
        step: String,
        part: String,
    },
    NoSuchMove {
        step: String,
        index: usize,
    },
    NoTool {
        step: String,
    },
    NoPath {
        step: String,
        index: usize,
    },
    BadPrint {
        step: String,
    },
    Gone {
        step: String,
    },
    RemovedButHere {
        step: String,
    },
    // 관절
    NoSuchLink {
        piece: String,
        link: usize,
    },
    NoNextJoint {
        piece: String,
    },
    BadMatrix {
        joint: usize,
    },
    OtherPose {
        stance: &'static str,
        found: usize,
        joints: usize,
    },
    // 지도
    NoSuch {
        place: String,
        what: &'static str,
        name: String,
    },
    // 선반
    Unreadable {
        why: String,
    },
    OtherPrint {
        print: String,
    },
    Elsewhere {
        what: &'static str,
        name: String,
    },
    NoEdition,
    SameTime {
        other: String,
    },
}

impl fmt::Display for Fault {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::Missing { file } => write!(f, "{file}이 없다"),
            Self::TooBig { file, size, limit } => {
                write!(
                    f,
                    "{file}이 너무 크다: {size}바이트 (넘으면 안 되는 값 {limit})"
                )
            }
            Self::Broken { file, why } => write!(f, "{file}을 읽지 못했다: {why}"),
            Self::OtherFormat { file, found, known } => {
                write!(f, "{file}의 꼴 번호가 {found}이다. 아는 것은 {known}이다")
            }
            Self::BadName { what, name } => write!(
                f,
                "{what} 이름 '{name}'을 쓸 수 없다: 영어 소문자, 숫자, 붙임표만 쓴다"
            ),
            Self::Twice { what, name } => write!(f, "{what} 이름 '{name}'이 두 번 나온다"),
            Self::BadTime { file, text } => write!(
                f,
                "{file}의 때 '{text}'를 읽지 못했다: 2026-12-31T05:51:00+09:00처럼 적는다"
            ),
            Self::NotUnit { place, what } => {
                write!(f, "{place}의 방향({what})이 길이 1이 아니다")
            }
            Self::NotPositive { place, what } => {
                write!(f, "{place}의 {what}가 0보다 크지 않다")
            }
            Self::NoShape { file, name } => write!(f, "'{name}'의 모양이 {file}에 없다"),
            Self::UnknownShape { file, name } => {
                write!(f, "{file}에 목록에 없는 모양 '{name}'이 있다")
            }
            Self::NoSuchPart { step, part } => {
                write!(f, "단계 '{step}'가 없는 부품 '{part}'를 가리킨다")
            }
            Self::NoSuchMove { step, index } => {
                write!(f, "단계 '{step}'가 없는 묶음 {index}를 가리킨다")
            }
            Self::NoTool { step } => {
                write!(f, "단계 '{step}'에 공구가 없는데 공구 끝의 말이 있다")
            }
            Self::NoPath { step, index } => {
                write!(
                    f,
                    "단계 '{step}'의 묶음 {index}에 부품이나 끼우는 길이 없다"
                )
            }
            Self::BadPrint { step } => {
                write!(f, "단계 '{step}'의 지문이 16진수 열여섯 자리가 아니다")
            }
            Self::Gone { step } => write!(
                f,
                "앞 판에 있던 단계 '{step}'가 말없이 사라졌다: 정말 없앤 것이면 removed에 적는다"
            ),
            Self::RemovedButHere { step } => {
                write!(f, "단계 '{step}'가 없앤 목록(removed)에도 있고 지금도 있다")
            }
            Self::NoSuchLink { piece, link } => {
                write!(f, "덩어리 '{piece}'가 없는 링크 {link}에 붙어 있다")
            }
            Self::NoNextJoint { piece } => {
                write!(f, "덩어리 '{piece}'가 붙은 링크에 같이 돌 다음 관절이 없다")
            }
            Self::BadMatrix { joint } => {
                write!(f, "관절 {joint}의 행렬(zero)이 숫자 열여섯이 아니다")
            }
            Self::OtherPose {
                stance,
                found,
                joints,
            } => write!(
                f,
                "모습 {stance}의 관절각이 {found}개다. 관절은 {joints}개다"
            ),
            Self::NoSuch { place, what, name } => {
                write!(f, "{place}가 가리키는 {what} '{name}'이 없다")
            }
            Self::Unreadable { why } => write!(f, "폴더를 읽지 못했다: {why}"),
            Self::OtherPrint { print } => {
                write!(f, "폴더 이름이 내용의 지문({print})과 다르다")
            }
            Self::Elsewhere { what, name } => {
                write!(f, "안에 적힌 {what} 이름 '{name}'이 놓인 폴더와 다르다")
            }
            Self::NoEdition => write!(f, "판이 하나도 없다"),
            Self::SameTime { other } => write!(
                f,
                "설계가 바뀐 때가 같은 때인 판이 또 있다 ({other}): 어느 것이 지금인지 몰라 하나를 치워야 한다"
            ),
        }
    }
}
