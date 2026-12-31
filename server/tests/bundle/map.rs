//! 전체 지도 묶음의 검사.

use std::fs;
use std::path::Path;

use serde_json::{Value, json};
use site_server::bundle::map::{self, CODE_FILE, MAP_FILE};
use tempfile::TempDir;

use crate::small::{self, told};

const PLACE: &str = "map";

/// 틀리게 고치는 법과, 까닭에 나와야 하는 말
type Wrong<'a> = (&'a dyn Fn(&mut Value), &'a [&'a str]);

/// 두 파일 가운데 하나를 고친 묶음
fn edited(file: &str, edit: impl FnOnce(&mut Value)) -> TempDir {
    let folder = small::copy(PLACE);
    small::edit(&folder.path().join(file), edit);
    folder
}

fn blocked(folder: &Path, words: &[&str]) {
    told(&map::check(folder).expect_err("막혀야 한다"), words);
}

/// 목록에서 이 이름을 가진 것
fn named<'a>(list: &'a mut Value, id: &str) -> &'a mut Value {
    let list = list.as_array_mut().expect("목록");
    list.iter_mut()
        .find(|one| one["id"] == id)
        .expect("그 이름을 가진 것")
}

#[test]
fn good_bundle_passes() {
    let map = map::check(&small::edition(PLACE)).expect("바탕 묶음은 지나간다");
    assert_eq!(map.system.programs.len(), 7);
    assert_eq!(map.code.packages.len(), 7);
    assert_eq!(map.flows.len(), 1);
    assert!(map.odd.is_empty());
}

#[test]
fn other_format_is_blocked() {
    for file in [MAP_FILE, CODE_FILE] {
        let folder = edited(file, |m| m["format"] = json!(2));
        blocked(folder.path(), &[file, "꼴 번호", "2"]);
    }
}

#[test]
fn missing_file_is_blocked() {
    for file in [MAP_FILE, CODE_FILE] {
        let folder = small::copy(PLACE);
        fs::remove_file(folder.path().join(file)).expect("지우기");
        blocked(folder.path(), &[file, "없다"]);
    }
}

#[test]
fn unknown_field_is_blocked() {
    let folder = edited(MAP_FILE, |m| m["system"]["color"] = json!("red"));
    blocked(folder.path(), &[MAP_FILE, "color"]);
}

#[test]
fn time_that_cannot_be_read_is_blocked() {
    let folder = edited(MAP_FILE, |m| m["made_at"] = json!("어제"));
    blocked(folder.path(), &["어제", "2026-12-31T05:51:00+09:00"]);
}

#[test]
fn system_must_point_at_what_is_there() {
    let wrong: [Wrong; 5] = [
        (
            &|m| named(&mut m["system"]["programs"], "game")["place"] = json!("moon"),
            &["game", "자리 'moon'"],
        ),
        (
            &|m| m["system"]["links"][0]["to"] = json!("ghost"),
            &["선 'robot-module → ghost'", "도는 것 'ghost'"],
        ),
        (
            &|m| named(&mut m["system"]["programs"], "game")["packages"] = json!(["boxgame/gone"]),
            &["game", "꾸러미 'boxgame/gone'"],
        ),
        (
            &|m| m["flows"][0]["lanes"][2] = json!("ghost"),
            &["first-box", "도는 것 'ghost'"],
        ),
        (
            &|m| named(&mut m["system"]["programs"], "arm")["id"] = json!("game"),
            &["도는 것", "'game'이 두 번"],
        ),
    ];
    for (edit, words) in wrong {
        blocked(edited(MAP_FILE, edit).path(), words);
    }
}

#[test]
fn rows_and_loops_must_point_at_what_is_there() {
    let folder = edited(MAP_FILE, |m| m["flows"][0]["rows"][0]["to"] = json!(9));
    blocked(folder.path(), &["first-box", "줄기 '9'"]);
    let folder = edited(MAP_FILE, |m| m["flows"][0]["loops"][0]["last"] = json!(60));
    blocked(folder.path(), &["first-box", "줄 '60'"]);
    let folder = edited(MAP_FILE, |m| m["flows"][0]["loops"][0]["first"] = json!(4));
    blocked(folder.path(), &["first-box", "줄 '4'"]);
}

#[test]
fn packages_must_point_at_what_is_there() {
    let wrong: [Wrong; 4] = [
        (
            &|m| m["code"]["packages"][0]["repo"] = json!("nowhere"),
            &["boxarm/crates-api", "레포 'nowhere'"],
        ),
        (
            &|m| m["code"]["uses"][0]["to"] = json!("boxarm/gone"),
            &["의존", "'boxarm/gone'"],
        ),
        (
            &|m| m["code"]["packages"][0]["id"] = json!("boxarm/other"),
            &["boxarm/other", "꾸러미의 속"],
        ),
        (
            &|m| m["code"]["areas"][0]["repo"] = json!("nowhere"),
            &["코드의 자리", "레포 'nowhere'"],
        ),
    ];
    for (edit, words) in wrong {
        blocked(edited(MAP_FILE, edit).path(), words);
    }
}

#[test]
fn sizes_must_be_positive() {
    let folder = edited(MAP_FILE, |m| {
        named(&mut m["system"]["programs"], "arm")["box"] = json!([0, 0, 0, 40]);
    });
    blocked(folder.path(), &["arm", "크기", "0보다"]);
    let folder = edited(MAP_FILE, |m| m["code"]["packages"][0]["scale"] = json!(0));
    blocked(folder.path(), &["boxarm/crates-api", "scale", "0보다"]);
}

#[test]
fn types_must_point_at_what_is_there() {
    let wrong: [Wrong; 4] = [
        (
            &|c| named(&mut c["packages"], "boxgame/modules-game")["types"][0]["file"] = json!(7),
            &["boxgame/modules-game의 Match", "파일 '7'"],
        ),
        (
            &|c| {
                named(&mut c["packages"], "boxgame/modules-game")["types"][0]["links"][0]["to"] =
                    json!("Ghost");
            },
            &["boxgame/modules-game의 Match", "의 Ghost'"],
        ),
        (
            &|c| {
                named(&mut c["packages"], "boxgame/modules-game")["lines"][0]["to"] =
                    json!("Ghost");
            },
            &["boxgame/modules-game", "타입 'Ghost'"],
        ),
        (
            &|c| {
                named(&mut c["packages"], "boxgame/modules-game")["types"][1]["id"] =
                    json!("Match");
            },
            &["타입", "'Match'이 두 번"],
        ),
    ];
    for (edit, words) in wrong {
        blocked(edited(CODE_FILE, edit).path(), words);
    }
}
