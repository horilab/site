//! 전체 지도 하나의 묶음: `map.json`(구조, 코드의 전체 그림, 흐름)과 `code.json`(꾸러미마다의 속).
//!
//! 화면은 자리와 이름을 믿고 그린다. 그래서 가리키는 것이 모두 있는지, 크기가 쓸 수 있는 값인지 여기서 본다.

use std::collections::{HashMap, HashSet};
use std::path::Path;

use super::Fault;
use super::file::{numbered, read};
use super::rule::{names, time};
use crate::types::{Box4, CodeInside, Flow, MAP_FORMAT, Map, PackageInside};

pub const MAP_FILE: &str = "map.json";
pub const CODE_FILE: &str = "code.json";

/// `map.json`이 넘으면 안 되는 크기 [바이트]. 꾸러미 51개에 100 KB쯤이다
const MAP_LIMIT: u64 = 2 << 20;
/// `code.json`이 넘으면 안 되는 크기 [바이트]. 타입 1,500개에 2 MB쯤이다
const CODE_LIMIT: u64 = 16 << 20;

/// 묶음을 읽고 검사한다
pub fn check(folder: &Path) -> Result<Map, Vec<Fault>> {
    let mut faults = Vec::new();
    let map = read(folder, MAP_FILE, MAP_LIMIT)
        .and_then(|data| numbered::<Map>(MAP_FILE, &data, MAP_FORMAT))
        .map_err(|fault| faults.push(fault));
    let code = read(folder, CODE_FILE, CODE_LIMIT)
        .and_then(|data| numbered::<CodeInside>(CODE_FILE, &data, MAP_FORMAT))
        .map_err(|fault| faults.push(fault));
    if let (Ok(map), Ok(code)) = (&map, &code) {
        faults.extend(time(MAP_FILE, &map.made_at).err());
        system(map, &mut faults);
        overview(map, code, &mut faults);
        for package in &code.packages {
            inside(package, &mut faults);
        }
        far(code, &mut faults);
        for flow in &map.flows {
            rows(flow, map, &mut faults);
        }
    }
    match map {
        Ok(map) if faults.is_empty() => Ok(map),
        _ => Err(faults),
    }
}

/// 가리키는 이름이 목록에 있는가
struct Known<'a> {
    what: &'static str,
    ids: HashSet<&'a str>,
}

impl<'a> Known<'a> {
    fn new(what: &'static str, ids: impl IntoIterator<Item = &'a String>) -> Self {
        let ids = ids.into_iter().map(String::as_str).collect();
        Self { what, ids }
    }

    fn need(&self, place: &str, id: &str, faults: &mut Vec<Fault>) {
        if !self.ids.contains(id) {
            faults.push(Fault::NoSuch {
                place: place.to_owned(),
                what: self.what,
                name: id.to_owned(),
            });
        }
    }
}

fn sized(place: &str, at: Box4, faults: &mut Vec<Fault>) {
    let [_, _, wide, high] = at.0;
    if wide <= 0.0 || high <= 0.0 {
        faults.push(Fault::NotPositive {
            place: place.to_owned(),
            what: "크기",
        });
    }
}

/// 구조: 자리, 도는 것, 잇는 선
fn system(map: &Map, faults: &mut Vec<Fault>) {
    let repos = map.repos.iter().map(|repo| ("레포", &repo.id));
    let places = map.system.places.iter().map(|place| ("자리", &place.id));
    let programs = map.system.programs.iter().map(|one| ("도는 것", &one.id));
    let flows = map.flows.iter().map(|flow| ("흐름", &flow.id));
    names(repos.chain(places).chain(programs).chain(flows), faults);

    let places = Known::new("자리", map.system.places.iter().map(|place| &place.id));
    let programs = Known::new("도는 것", map.system.programs.iter().map(|one| &one.id));
    let packages = Known::new("꾸러미", map.code.packages.iter().map(|one| &one.id));
    for place in &map.system.places {
        sized(&place.id, place.at, faults);
    }
    for program in &map.system.programs {
        places.need(&program.id, &program.place, faults);
        sized(&program.id, program.at, faults);
        for package in &program.packages {
            packages.need(&program.id, package, faults);
        }
    }
    for link in &map.system.links {
        let place = format!("선 '{} → {}'", link.from, link.to);
        programs.need(&place, &link.from, faults);
        programs.need(&place, &link.to, faults);
    }
}

/// 코드의 전체 그림: 레포, 꾸러미, 의존. 꾸러미마다 속이 하나씩 있다
fn overview(map: &Map, code: &CodeInside, faults: &mut Vec<Fault>) {
    let repos = Known::new("레포", map.repos.iter().map(|repo| &repo.id));
    let packages = Known::new("꾸러미", map.code.packages.iter().map(|one| &one.id));
    let insides = Known::new("꾸러미의 속", code.packages.iter().map(|one| &one.id));
    twice(
        "꾸러미",
        map.code.packages.iter().map(|one| &one.id),
        faults,
    );
    for area in &map.code.areas {
        repos.need("코드의 자리", &area.repo, faults);
        sized(&area.repo, area.at, faults);
    }
    for package in &map.code.packages {
        repos.need(&package.id, &package.repo, faults);
        insides.need(&package.id, &package.id, faults);
        sized(&package.id, package.at, faults);
        sized(&package.id, package.view, faults);
        if package.scale <= 0.0 {
            faults.push(Fault::NotPositive {
                place: package.id.clone(),
                what: "scale",
            });
        }
        for other in &package.uses {
            packages.need(&package.id, other, faults);
        }
    }
    for need in &map.code.uses {
        packages.need("의존", &need.from, faults);
        packages.need("의존", &need.to, faults);
    }
}

fn twice<'a>(
    what: &'static str,
    ids: impl IntoIterator<Item = &'a String>,
    faults: &mut Vec<Fault>,
) {
    let mut seen = HashSet::new();
    for id in ids {
        if !seen.insert(id) {
            faults.push(Fault::Twice {
                what,
                name: id.clone(),
            });
        }
    }
}

/// 꾸러미 하나의 속: 파일, 타입, 한 파일 안의 선
fn inside(package: &PackageInside, faults: &mut Vec<Fault>) {
    let types = Known::new("타입", package.types.iter().map(|one| &one.id));
    twice("타입", package.types.iter().map(|one| &one.id), faults);
    for file in &package.files {
        sized(&file.path, file.at, faults);
    }
    for one in &package.types {
        let place = format!("{}의 {}", package.id, one.id);
        sized(&place, one.at, faults);
        if one.file as usize >= package.files.len() {
            faults.push(Fault::NoSuch {
                place,
                what: "파일",
                name: one.file.to_string(),
            });
        }
    }
    for line in &package.lines {
        types.need(&package.id, &line.from, faults);
        types.need(&package.id, &line.to, faults);
    }
}

/// 타입끼리의 관계가 가리키는 타입이 있는가. 다른 꾸러미의 것도 있다
fn far(code: &CodeInside, faults: &mut Vec<Fault>) {
    let known: HashMap<&str, HashSet<&str>> = code
        .packages
        .iter()
        .map(|package| {
            let types = package.types.iter().map(|one| one.id.as_str()).collect();
            (package.id.as_str(), types)
        })
        .collect();
    for package in &code.packages {
        for one in &package.types {
            for link in &one.links {
                let found = known
                    .get(link.package.as_str())
                    .is_some_and(|types| types.contains(link.to.as_str()));
                if !found {
                    faults.push(Fault::NoSuch {
                        place: format!("{}의 {}", package.id, one.id),
                        what: "타입",
                        name: format!("{}의 {}", link.package, link.to),
                    });
                }
            }
        }
    }
}

/// 흐름 하나: 줄이 있는 줄기를 가리키고, 되풀이가 있는 줄을 가리킨다
fn rows(flow: &Flow, map: &Map, faults: &mut Vec<Fault>) {
    let programs = Known::new("도는 것", map.system.programs.iter().map(|one| &one.id));
    for lane in &flow.lanes {
        programs.need(&flow.id, lane, faults);
    }
    let mut need = |what, index: u32, count: usize| {
        if index as usize >= count {
            faults.push(Fault::NoSuch {
                place: format!("흐름 '{}'", flow.id),
                what,
                name: index.to_string(),
            });
        }
    };
    for row in &flow.rows {
        need("줄기", row.from, flow.lanes.len());
        need("줄기", row.to, flow.lanes.len());
    }
    for one in &flow.loops {
        need("줄", one.first, one.last as usize + 1);
        need("줄", one.last, flow.rows.len());
    }
}
