//! 여러 갈래의 묶음이 같이 쓰는 검사.

use std::collections::HashSet;

use time::OffsetDateTime;
use time::format_description::well_known::Rfc3339;

use super::Fault;
use super::file::PRINT_LENGTH;
use crate::types::Vec3;

/// 이름의 꼴과 겹침. (무엇의 이름, 이름)
pub fn names<'a>(
    all: impl IntoIterator<Item = (&'static str, &'a String)>,
    faults: &mut Vec<Fault>,
) {
    let mut seen = HashSet::new();
    for (what, name) in all {
        if !is_name(name) {
            faults.push(Fault::BadName {
                what,
                name: name.clone(),
            });
        }
        if !seen.insert((what, name)) {
            faults.push(Fault::Twice {
                what,
                name: name.clone(),
            });
        }
    }
}

/// 영어 소문자, 숫자, 붙임표. 붙임표로 시작하거나 끝나지 않는다
pub fn is_name(name: &str) -> bool {
    !name.is_empty()
        && !name.starts_with('-')
        && !name.ends_with('-')
        && name
            .bytes()
            .all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b == b'-')
}

/// 내용의 지문처럼 생겼는가
pub fn is_print(text: &str) -> bool {
    text.len() == PRINT_LENGTH && text.bytes().all(|b| b.is_ascii_hexdigit())
}

/// 반올림한 방향까지 받는다
pub fn is_unit(v: &Vec3) -> bool {
    (v.0.iter().map(|x| x * x).sum::<f64>().sqrt() - 1.0).abs() < 1e-3
}

/// 목록에 적힌 것과 모양이 하나씩 짝이 맞는가
pub fn matches<'a>(
    file: &'static str,
    listed: impl IntoIterator<Item = &'a String>,
    shapes: &[String],
    faults: &mut Vec<Fault>,
) {
    let mut left: HashSet<&str> = HashSet::new();
    for shape in shapes {
        if !left.insert(shape) {
            faults.push(Fault::Twice {
                what: "모양",
                name: shape.clone(),
            });
        }
    }
    for name in listed {
        if !left.remove(name.as_str()) {
            faults.push(Fault::NoShape {
                file,
                name: name.clone(),
            });
        }
    }
    let mut left: Vec<&str> = left.into_iter().collect();
    left.sort_unstable();
    faults.extend(left.into_iter().map(|name| Fault::UnknownShape {
        file,
        name: name.to_owned(),
    }));
}

/// 적힌 때를 읽는다
pub fn time(file: &'static str, text: &str) -> Result<OffsetDateTime, Fault> {
    OffsetDateTime::parse(text, &Rfc3339).map_err(|_| Fault::BadTime {
        file,
        text: text.to_owned(),
    })
}
