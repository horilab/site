//! 묶음 읽기와 꼴 검사. 올리기 전 검사(`site check <폴더>`)와 서버가 같은 코드를 쓴다.
//!
//! 묶음은 폴더 하나다: `guide.json`(단계)과 `parts.glb`(부품 모양). 폴더 이름이 내용의 지문([`print`])이라 한 번 올린
//! 것은 바뀌지 않는다. 검사는 처음 걸린 데서 멈추지 않고 틀린 곳을 모두 모아 알린다.
//!
//! `parts.glb`의 꼴: 노드 이름이 부품의 이름이고, 점마다 `COLOR_0`에 (면 번호 ÷ 255, 선이 자란 정도, 0, 1)이 실려 있다.

use std::collections::{BTreeMap, HashSet};
use std::fmt;
use std::fs;
use std::io;
use std::path::Path;

use serde::Deserialize;
use serde::de::DeserializeOwned;
use sha2::{Digest, Sha256};

use crate::types::{GUIDE_FORMAT, Guide, Mark, Step, Vec3};

pub const GUIDE_FILE: &str = "guide.json";
pub const PARTS_FILE: &str = "parts.glb";

/// `guide.json`이 넘으면 안 되는 크기 [바이트]. 129단계가 0.13 MB다
pub const GUIDE_LIMIT: u64 = 1 << 20;
/// `parts.glb`가 넘으면 안 되는 크기 [바이트]. 부품 366개가 2.1 MB다
pub const PARTS_LIMIT: u64 = 6 << 20;

/// 묶음이 막힌 까닭 하나
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Fault {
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
    BadName {
        what: &'static str,
        name: String,
    },
    Twice {
        what: &'static str,
        name: String,
    },
    NoSuchPart {
        step: String,
        part: String,
    },
    NoSuchMove {
        step: String,
        index: usize,
    },
    NoPath {
        step: String,
        index: usize,
    },
    BadPrint {
        step: String,
    },
    BadView {
        step: String,
    },
    NotUnit {
        step: String,
        what: &'static str,
    },
    NoShape {
        part: String,
    },
    ShapeWithoutPart {
        name: String,
    },
    Gone {
        step: String,
    },
    RemovedButHere {
        step: String,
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
            Self::NoSuchPart { step, part } => {
                write!(f, "단계 '{step}'가 없는 부품 '{part}'를 가리킨다")
            }
            Self::NoSuchMove { step, index } => {
                write!(f, "단계 '{step}'가 없는 묶음 {index}를 가리킨다")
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
            Self::BadView { step } => {
                write!(f, "단계 '{step}'의 비추는 폭이나 높이가 0보다 크지 않다")
            }
            Self::NotUnit { step, what } => {
                write!(f, "단계 '{step}'의 방향({what})이 길이 1이 아니다")
            }
            Self::NoShape { part } => write!(f, "부품 '{part}'의 모양이 {PARTS_FILE}에 없다"),
            Self::ShapeWithoutPart { name } => {
                write!(f, "{PARTS_FILE}에 부품 목록에 없는 모양 '{name}'이 있다")
            }
            Self::Gone { step } => write!(
                f,
                "앞 판에 있던 단계 '{step}'가 말없이 사라졌다: 정말 없앤 것이면 removed에 적는다"
            ),
            Self::RemovedButHere { step } => {
                write!(f, "단계 '{step}'가 없앤 목록(removed)에도 있고 지금도 있다")
            }
        }
    }
}

/// 묶음을 읽고 검사한다. `before`를 주면 그 판에 있던 단계가 말없이 사라졌는지도 본다.
pub fn check(folder: &Path, before: Option<&Guide>) -> Result<Guide, Vec<Fault>> {
    let mut faults = Vec::new();
    let guide = read(folder, GUIDE_FILE, GUIDE_LIMIT)
        .and_then(|data| guide(&data))
        .map_err(|fault| faults.push(fault));
    let shapes = read(folder, PARTS_FILE, PARTS_LIMIT)
        .and_then(|data| shapes(&data))
        .map_err(|fault| faults.push(fault));

    if let Ok(guide) = &guide {
        names(guide, &mut faults);
        let parts: HashSet<&str> = guide.parts.iter().map(|part| part.id.as_str()).collect();
        for step in guide.steps() {
            one_step(step, &parts, &mut faults);
        }
        if let Ok(shapes) = &shapes {
            matches(guide, shapes, &mut faults);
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

/// 묶음 폴더의 지문: 파일마다 `<sha256>  <이름>` 한 줄씩을 이름 차례로 이은 글의 sha256, 앞 열여섯 자리.
/// NAS에서 `sha256sum * | sha256sum`으로 같은 값을 다시 셈할 수 있다.
pub fn print(folder: &Path) -> io::Result<String> {
    let mut lines = BTreeMap::new();
    for entry in fs::read_dir(folder)? {
        let entry = entry?;
        if entry.file_type()?.is_file() {
            let name = entry.file_name().to_string_lossy().into_owned();
            lines.insert(name, hex(&Sha256::digest(fs::read(entry.path())?)));
        }
    }
    let text: String = lines
        .iter()
        .map(|(name, sum)| format!("{sum}  {name}\n"))
        .collect();
    let mut print = hex(&Sha256::digest(text.as_bytes()));
    print.truncate(PRINT_LENGTH);
    Ok(print)
}

const PRINT_LENGTH: usize = 16;

fn hex(bytes: &[u8]) -> String {
    bytes.iter().map(|byte| format!("{byte:02x}")).collect()
}

fn read(folder: &Path, file: &'static str, limit: u64) -> Result<Vec<u8>, Fault> {
    let path = folder.join(file);
    let size = match fs::metadata(&path) {
        Ok(found) if found.is_file() => found.len(),
        _ => return Err(Fault::Missing { file }),
    };
    if size > limit {
        return Err(Fault::TooBig { file, size, limit });
    }
    fs::read(&path).map_err(|e| Fault::Broken {
        file,
        why: e.to_string(),
    })
}

fn json<T: DeserializeOwned>(file: &'static str, data: &[u8]) -> Result<T, Fault> {
    serde_json::from_slice(data).map_err(|e| Fault::Broken {
        file,
        why: e.to_string(),
    })
}

/// 꼴 번호부터 보고 읽는다: 다른 꼴이면 모르는 칸이 있다는 말 대신 번호가 다르다고 알린다
fn guide(data: &[u8]) -> Result<Guide, Fault> {
    #[derive(Deserialize)]
    struct Numbered {
        format: u64,
    }
    let Numbered { format } = json(GUIDE_FILE, data)?;
    if format != u64::from(GUIDE_FORMAT) {
        return Err(Fault::OtherFormat {
            file: GUIDE_FILE,
            found: format,
            known: GUIDE_FORMAT,
        });
    }
    json(GUIDE_FILE, data)
}

/// GLB에 든 모양의 이름. 끝까지 다 받은 파일인지, 화면이 쓰는 칸이 있는지도 본다
fn shapes(data: &[u8]) -> Result<Vec<String>, Fault> {
    let broken = |why: &str| Fault::Broken {
        file: PARTS_FILE,
        why: why.to_owned(),
    };
    let word = |at: usize| -> Option<usize> {
        let bytes = data.get(at..at + 4)?.try_into().ok()?;
        usize::try_from(u32::from_le_bytes(bytes)).ok()
    };
    if data.get(..4) != Some(b"glTF") || word(4) != Some(2) {
        return Err(broken("GLB 2가 아니다"));
    }
    if word(8) != Some(data.len()) {
        return Err(broken("적힌 길이와 파일의 길이가 다르다 (다 받지 못했다)"));
    }

    #[derive(Deserialize)]
    struct Document {
        #[serde(default)]
        nodes: Vec<Node>,
        #[serde(default)]
        meshes: Vec<Mesh>,
    }
    #[derive(Deserialize)]
    struct Node {
        name: Option<String>,
    }
    #[derive(Deserialize)]
    struct Mesh {
        primitives: Vec<Primitive>,
    }
    #[derive(Deserialize)]
    struct Primitive {
        attributes: BTreeMap<String, u32>,
    }
    let length = word(12).ok_or_else(|| broken("머리가 없다"))?;
    let text = data
        .get(20..20 + length)
        .ok_or_else(|| broken("머리가 잘렸다"))?;
    let document: Document = json(PARTS_FILE, text)?;
    let drawn = document.meshes.iter().flat_map(|mesh| &mesh.primitives);
    for primitive in drawn {
        for field in ["POSITION", "COLOR_0"] {
            if !primitive.attributes.contains_key(field) {
                return Err(broken(&format!("{field} 칸이 없는 모양이 있다")));
            }
        }
    }
    Ok(document.nodes.into_iter().filter_map(|n| n.name).collect())
}

/// 이름의 꼴과 겹침
fn names(guide: &Guide, faults: &mut Vec<Fault>) {
    let robot = [("로봇", &guide.robot), ("가이드", &guide.guide)];
    let parts = guide.parts.iter().map(|part| ("부품", &part.id));
    let chapters = guide.chapters.iter().map(|chapter| ("장", &chapter.id));
    let steps = guide.steps().map(|step| ("단계", &step.id));
    let mut seen = HashSet::new();
    for (what, name) in robot.into_iter().chain(parts).chain(chapters).chain(steps) {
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
fn is_name(name: &str) -> bool {
    !name.is_empty()
        && !name.starts_with('-')
        && !name.ends_with('-')
        && name
            .bytes()
            .all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b == b'-')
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
        Mark::Push { moves, .. } | Mark::Avoid { moves, .. } => Some(*moves),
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
    for (index, moved) in step.moves.iter().enumerate() {
        if moved.parts.is_empty() || moved.path.is_empty() {
            faults.push(Fault::NoPath {
                step: name(),
                index,
            });
        }
    }
    if step.print.len() != PRINT_LENGTH || !step.print.bytes().all(|b| b.is_ascii_hexdigit()) {
        faults.push(Fault::BadPrint { step: name() });
    }
    if step.view.width <= 0.0 || step.view.height <= 0.0 {
        faults.push(Fault::BadView { step: name() });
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
            faults.push(Fault::NotUnit { step: name(), what });
        }
    }
}

/// 반올림한 방향까지 받는다
fn is_unit(v: &Vec3) -> bool {
    (v.0.iter().map(|x| x * x).sum::<f64>().sqrt() - 1.0).abs() < 1e-3
}

/// 부품 목록과 모양이 하나씩 짝이 맞는가
fn matches(guide: &Guide, shapes: &[String], faults: &mut Vec<Fault>) {
    let mut left: HashSet<&str> = HashSet::new();
    for shape in shapes {
        if !left.insert(shape) {
            faults.push(Fault::Twice {
                what: "모양",
                name: shape.clone(),
            });
        }
    }
    for part in &guide.parts {
        if !left.remove(part.id.as_str()) {
            faults.push(Fault::NoShape {
                part: part.id.clone(),
            });
        }
    }
    let mut left: Vec<&str> = left.into_iter().collect();
    left.sort_unstable();
    faults.extend(left.into_iter().map(|name| Fault::ShapeWithoutPart {
        name: name.to_owned(),
    }));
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
