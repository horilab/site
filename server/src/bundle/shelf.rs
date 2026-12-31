//! 묶음이 놓이는 폴더(`bundles/`)를 훑어 지금 판을 가리키는 표를 만든다.
//!
//! ```text
//! <로봇>/model/<지문>/     메인에 세우는 로봇
//! <로봇>/<가이드>/<지문>/   조립 가이드
//! map/<지문>/             전체 지도
//! ```
//!
//! 로봇과 가이드의 목록은 폴더에서만 나온다. 그래서 로봇을 더하는 일은 폴더를 더하는 일이다. 판이 여럿이면 설계가 가장
//! 나중에 바뀐 것이 지금 판이다.

use std::cmp::Reverse;
use std::fs;
use std::io;
use std::path::Path;

use time::OffsetDateTime;

use super::file::{numbered, read};
use super::rule::{is_name, time};
use super::{Fault, guide, map, model, print};
use crate::types::{
    DesignState, Edition, GuideEntry, INDEX_FORMAT, Index, MapEntry, Model, Robot, Step, StepName,
};

pub const INDEX_FILE: &str = "index.json";
/// `index.json`이 넘으면 안 되는 크기 [바이트]
const INDEX_LIMIT: u64 = 1 << 20;
/// 메인에 세우는 로봇이 놓이는 폴더. 가이드의 이름으로는 쓰지 못한다
const MODEL: &str = "model";
/// 전체 지도가 놓이는 폴더. 로봇의 이름으로는 쓰지 못한다
const MAP: &str = "map";

/// 막힌 곳 하나: 선반에서 본 폴더와 까닭
pub type Wrong = (String, Fault);

/// 판 하나와 설계가 바뀐 때
struct Found<T> {
    edition: Edition,
    time: OffsetDateTime,
    what: T,
}

/// 지금 판을 가리키는 표를 읽는다
pub fn load(shelf: &Path) -> Result<Index, Fault> {
    let data = read(shelf, INDEX_FILE, INDEX_LIMIT)?;
    numbered(INDEX_FILE, &data, INDEX_FORMAT)
}

/// 선반을 훑는다. 막힌 판이 하나라도 있으면 표를 만들지 않고 막힌 곳을 모두 알린다
pub fn index(shelf: &Path) -> Result<Index, Vec<Wrong>> {
    let mut wrong = Vec::new();
    let mut robots: Vec<(u32, Robot)> = folders(shelf, "", &mut wrong)
        .into_iter()
        .filter(|id| id != MAP)
        .filter_map(|id| robot(shelf, id, &mut wrong))
        .collect();
    let map = shelf.join(MAP).is_dir().then(|| {
        newest(shelf, MAP, &mut wrong, |folder| {
            map::check(folder).map(|map| (map.made_at, ()))
        })
    });
    if !wrong.is_empty() {
        return Err(wrong);
    }
    robots.sort_by(|(a, x), (b, y)| (a, &x.id).cmp(&(b, &y.id)));
    Ok(Index {
        format: INDEX_FORMAT,
        robots: robots.into_iter().map(|(_, robot)| robot).collect(),
        map: map.flatten().map(|Found { edition, .. }| MapEntry {
            now: edition,
            state: DesignState::Same,
        }),
    })
}

/// 로봇 하나와 메인에 놓는 차례
fn robot(shelf: &Path, id: String, wrong: &mut Vec<Wrong>) -> Option<(u32, Robot)> {
    let mut guides = Vec::new();
    for name in folders(shelf, &id, wrong) {
        if name != MODEL {
            let place = format!("{id}/{name}");
            guides.extend(newest(shelf, &place, wrong, |folder| {
                let guide = guide::check(folder, None)?;
                let at = [("로봇", &guide.robot, &id), ("가이드", &guide.guide, &name)];
                home(at)?;
                Ok((guide.made_at.clone(), guide))
            }));
        }
    }
    let place = format!("{id}/{MODEL}");
    let model: Found<Model> = newest(shelf, &place, wrong, |folder| {
        let model = model::check(folder)?;
        home([("로봇", &model.robot, &id)])?;
        Ok((model.made_at.clone(), model))
    })?;
    guides.sort_by_key(|found| Reverse(found.time));
    let guides = guides
        .into_iter()
        .map(|Found { edition, what, .. }| GuideEntry {
            steps: what.steps().map(name_of).collect(),
            id: what.guide,
            title: what.title,
            now: edition,
            state: DesignState::Same,
            remarks: Vec::new(),
        })
        .collect();
    let robot = Robot {
        id,
        title: model.what.title,
        model: model.edition,
        guides,
    };
    Some((model.what.order, robot))
}

fn name_of(step: &Step) -> StepName {
    StepName {
        id: step.id.clone(),
        title: step.title.clone(),
        print: step.print.clone(),
    }
}

/// 한 자리의 판을 모두 검사하고 설계가 가장 나중에 바뀐 것을 고른다
fn newest<T>(
    shelf: &Path,
    place: &str,
    wrong: &mut Vec<Wrong>,
    check: impl Fn(&Path) -> Result<(String, T), Vec<Fault>>,
) -> Option<Found<T>> {
    let mut found: Vec<Found<T>> = Vec::new();
    for name in folders(shelf, place, wrong) {
        let folder = shelf.join(place).join(&name);
        let read = check(&folder).and_then(|(made_at, what)| {
            let print = print(&folder).map_err(|e| vec![unreadable(&e)])?;
            if print != name {
                return Err(vec![Fault::OtherPrint { print }]);
            }
            let time = time(INDEX_FILE, &made_at).map_err(|fault| vec![fault])?;
            Ok(Found {
                edition: Edition { print, made_at },
                time,
                what,
            })
        });
        match read {
            Ok(edition) => found.push(edition),
            Err(faults) => {
                wrong.extend(faults.into_iter().map(|f| (format!("{place}/{name}"), f)));
                return None;
            }
        }
    }
    found.sort_by_key(|edition| edition.time);
    let Some(now) = found.pop() else {
        wrong.push((place.to_owned(), Fault::NoEdition));
        return None;
    };
    if let Some(same) = found.last().filter(|before| before.time == now.time) {
        let other = format!("{}, {}", now.edition.print, same.edition.print);
        wrong.push((place.to_owned(), Fault::SameTime { other }));
    }
    Some(now)
}

/// 안에 적힌 이름이 놓인 폴더와 같은가. (무엇의 이름, 안에 적힌 것, 폴더)
fn home<const N: usize>(names: [(&'static str, &String, &String); N]) -> Result<(), Vec<Fault>> {
    let wrong: Vec<Fault> = names
        .into_iter()
        .filter(|(_, inside, folder)| inside != folder)
        .map(|(what, name, _)| Fault::Elsewhere {
            what,
            name: name.clone(),
        })
        .collect();
    if wrong.is_empty() { Ok(()) } else { Err(wrong) }
}

/// 한 자리에 있는 폴더의 이름, 이름 차례로. 없는 자리면 비어 있다
fn folders(shelf: &Path, place: &str, wrong: &mut Vec<Wrong>) -> Vec<String> {
    let read = || -> io::Result<Vec<String>> {
        let mut names = Vec::new();
        for entry in fs::read_dir(shelf.join(place))? {
            let entry = entry?;
            if entry.file_type()?.is_dir() {
                names.push(entry.file_name().to_string_lossy().into_owned());
            }
        }
        names.sort();
        Ok(names)
    };
    let names = match read() {
        Ok(names) => names,
        Err(e) if e.kind() == io::ErrorKind::NotFound && !place.is_empty() => Vec::new(),
        Err(e) => {
            wrong.push((place.to_owned(), unreadable(&e)));
            Vec::new()
        }
    };
    let (good, bad): (Vec<_>, Vec<_>) = names.into_iter().partition(|name| is_name(name));
    wrong.extend(bad.into_iter().map(|name| {
        let place = if place.is_empty() { "선반" } else { place };
        (
            place.to_owned(),
            Fault::BadName {
                what: "폴더", name
            },
        )
    }));
    good
}

fn unreadable(e: &io::Error) -> Fault {
    Fault::Unreadable { why: e.to_string() }
}
