//! 조립 가이드 하나의 묶음: `guide.json`(장과 단계)과 `parts.glb`(부품 모양).
//!
//! `parts.glb`의 꼴: 노드 이름이 부품의 이름이고, 점마다 `COLOR_0`에 (면 번호 ÷ 255, 선이 자란 정도, 0, 1)이 실려 있다.

use std::collections::HashSet;
use std::path::Path;

use super::Fault;
use super::file::{numbered, read, shapes};
use super::rule::{is_print, is_unit, matches, names, time};
use crate::types::{GUIDE_FORMAT, Guide, Mark, Step};

pub const GUIDE_FILE: &str = "guide.json";
pub const PARTS_FILE: &str = "parts.glb";

/// `guide.json`이 넘으면 안 되는 크기 [바이트]. 129단계가 0.13 MB다
pub const GUIDE_LIMIT: u64 = 1 << 20;
/// `parts.glb`가 넘으면 안 되는 크기 [바이트]. 부품 366개가 2.1 MB다
pub const PARTS_LIMIT: u64 = 6 << 20;

/// 장과 단계를 읽는다. 올릴 때 이미 검사한 것이라 꼴만 본다
pub fn load(folder: &Path) -> Result<Guide, Fault> {
    let data = read(folder, GUIDE_FILE, GUIDE_LIMIT)?;
    numbered(GUIDE_FILE, &data, GUIDE_FORMAT)
}

/// 묶음을 읽고 검사한다. `before`를 주면 그 판에 있던 단계가 말없이 사라졌는지도 본다.
pub fn check(folder: &Path, before: Option<&Guide>) -> Result<Guide, Vec<Fault>> {
    let mut faults = Vec::new();
    let guide = load(folder).map_err(|fault| faults.push(fault));
    let shapes = read(folder, PARTS_FILE, PARTS_LIMIT)
        .and_then(|data| shapes(PARTS_FILE, &data, &["POSITION", "COLOR_0"]))
        .map_err(|fault| faults.push(fault));

    if let Ok(guide) = &guide {
        names(all_names(guide), &mut faults);
        faults.extend(time(GUIDE_FILE, &guide.made_at).err());
        let parts: HashSet<&str> = guide.parts.iter().map(|part| part.id.as_str()).collect();
        for step in guide.steps() {
            one_step(step, &parts, &mut faults);
        }
        if let Ok(shapes) = &shapes {
            let listed = guide.parts.iter().map(|part| &part.id);
            matches(PARTS_FILE, listed, shapes, &mut faults);
        }
        if let Some(before) = before {
            gone(guide, before, &mut faults);
        }
    }
    match guide {
        Ok(guide) if faults.is_empty() => Ok(guide),
        _ => Err(faults),
    }
}

fn all_names(guide: &Guide) -> impl Iterator<Item = (&'static str, &String)> {
    let robot = [("로봇", &guide.robot), ("가이드", &guide.guide)];
    let parts = guide.parts.iter().map(|part| ("부품", &part.id));
    let chapters = guide.chapters.iter().map(|chapter| ("장", &chapter.id));
    let steps = guide.steps().map(|step| ("단계", &step.id));
    robot.into_iter().chain(parts).chain(chapters).chain(steps)
}

/// 단계 하나가 있는 부품과 묶음만 가리키고, 숫자가 쓸 수 있는 값인가
fn one_step(step: &Step, parts: &HashSet<&str>, faults: &mut Vec<Fault>) {
    let compare = step.compare.iter().flat_map(|c| {
        let lists = [&c.around, &c.against, &c.shown, &c.wrong.parts];
        lists.into_iter().flatten()
    });
    let mut missing: Vec<&String> = step
        .placed
        .iter()
        .chain(
            step.moves
                .iter()
                .flat_map(|m| m.parts.iter().chain(&m.along)),
        )
        .chain(&step.wires)
        .chain(step.uses.iter().flat_map(|u| &u.parts))
        .chain(compare)
        .filter(|part| !parts.contains(part.as_str()))
        .collect();
    missing.sort();
    missing.dedup();
    let name = || step.id.clone();
    faults.extend(missing.into_iter().map(|part| Fault::NoSuchPart {
        step: name(),
        part: part.clone(),
    }));

    let turns = step.tool.iter().flat_map(|tool| &tool.turns);
    let marked = step.marks.iter().filter_map(|mark| match mark {
        Mark::Push { moves, .. } => *moves,
        Mark::Avoid { moves, .. } => Some(*moves),
        _ => None,
    });
    for index in turns.clone().map(|turn| turn.moves).chain(marked) {
        if index >= step.moves.len() {
            faults.push(Fault::NoSuchMove {
                step: name(),
                index,
            });
        }
    }
    let words = step
        .marks
        .iter()
        .any(|mark| matches!(mark, Mark::Word { .. }));
    if words && step.tool.is_none() {
        faults.push(Fault::NoTool { step: name() });
    }
    for (index, moved) in step.moves.iter().enumerate() {
        if moved.parts.is_empty() || moved.path.is_empty() {
            faults.push(Fault::NoPath {
                step: name(),
                index,
            });
        }
    }
    if !is_print(&step.print) {
        faults.push(Fault::BadPrint { step: name() });
    }
    let place = || format!("단계 '{}'", step.id);
    for (what, size) in [
        ("view.width", step.view.width),
        ("view.height", step.view.height),
    ] {
        if size <= 0.0 {
            faults.push(Fault::NotPositive {
                place: place(),
                what,
            });
        }
    }

    let view = [("up", &step.view.up), ("toward", &step.view.toward)];
    let path = step.moves.iter().flat_map(|m| &m.path);
    let compare = step.compare.iter().flat_map(|c| {
        let seen = [
            ("compare.toward", &c.view.toward),
            ("compare.right", &c.view.right),
        ];
        let cut = c.cut.iter().map(|cut| ("compare.cut", &cut.dir));
        let tilt = c.wrong.tilt.iter().map(|tilt| ("compare.tilt", &tilt.axis));
        seen.into_iter().chain(cut).chain(tilt)
    });
    let directions = view
        .into_iter()
        .chain(path.map(|leg| ("path", &leg.dir)))
        .chain(turns.flat_map(|turn| [("turn.axis", &turn.axis), ("turn.zero", &turn.zero)]))
        .chain(step.marks.iter().filter_map(|mark| match mark {
            Mark::Push { axis, .. } | Mark::Hold { axis, .. } => Some(("mark.axis", axis)),
            Mark::To { dir, .. } => Some(("mark.dir", dir)),
            _ => None,
        }))
        .chain(compare);
    for (what, direction) in directions {
        if !is_unit(direction) {
            faults.push(Fault::NotUnit {
                place: place(),
                what,
            });
        }
    }
}

/// 앞 판의 단계가 말없이 사라졌는가. 완료와 메모가 단계의 이름에 붙어 있어서, 이름이 바뀌면 붙은 것을 잃는다
fn gone(guide: &Guide, before: &Guide, faults: &mut Vec<Fault>) {
    let now: HashSet<&str> = guide.steps().map(|step| step.id.as_str()).collect();
    let removed: HashSet<&str> = guide.removed.iter().map(String::as_str).collect();
    let known = before.steps().map(|step| &step.id).chain(&before.removed);
    for step in known {
        if !now.contains(step.as_str()) && !removed.contains(step.as_str()) {
            faults.push(Fault::Gone { step: step.clone() });
        }
    }
    for step in &guide.removed {
        if now.contains(step.as_str()) {
            faults.push(Fault::RemovedButHere { step: step.clone() });
        }
    }
}
