//! 선반 훑기: 묶음 폴더들에서 지금 판을 가리키는 표(`index.json`)를 만든다.

use std::fs;
use std::path::{Path, PathBuf};

use serde_json::json;
use site_server::bundle::{print, shelf};
use site_server::types::Index;
use tempfile::TempDir;

use crate::small::{self, copy_into};

/// 옮겨 온 작은 선반
fn copy() -> TempDir {
    let folder = tempfile::tempdir().expect("임시 폴더");
    copy_into(&small::shelf(), folder.path());
    folder
}

fn only_edition(place: &Path) -> PathBuf {
    let mut entries = fs::read_dir(place).expect("폴더");
    entries.next().expect("판 하나").expect("폴더").path()
}

/// 앞 판을 옮겨 한 곳을 고친 새 판을 놓는다. 이름은 제 지문이다
fn add(shelf: &Path, place: &str, file: &str, edit: impl FnOnce(&mut serde_json::Value)) -> String {
    let fresh = tempfile::tempdir().expect("임시 폴더");
    copy_into(&only_edition(&shelf.join(place)), fresh.path());
    small::edit(&fresh.path().join(file), edit);
    let name = print(fresh.path()).expect("지문");
    copy_into(fresh.path(), &shelf.join(place).join(&name));
    name
}

fn blocked(shelf: &Path, words: &[&str]) {
    let faults = shelf::index(shelf).expect_err("막혀야 한다");
    let text: String = faults
        .iter()
        .map(|(folder, fault)| format!("{folder}: {fault}\n"))
        .collect();
    for word in words {
        assert!(text.contains(word), "까닭에 '{word}'가 없다:\n{text}");
    }
}

#[test]
fn committed_index_is_what_the_folders_say() {
    let index = shelf::index(&small::shelf()).expect("작은 선반");
    let text = fs::read(small::shelf().join("index.json")).expect("읽기");
    assert_eq!(
        index,
        serde_json::from_slice::<Index>(&text).expect("index.json")
    );
    let seen: Vec<_> = index
        .robots
        .iter()
        .map(|robot| (robot.id.as_str(), robot.guides.len()))
        .collect();
    assert_eq!(seen, [("boxarm", 1), ("boxcar", 0)]);
    let steps: Vec<_> = index.robots[0].guides[0]
        .steps
        .iter()
        .map(|step| step.id.as_str())
        .collect();
    assert_eq!(
        steps,
        [
            "servo-into-base",
            "lid-on-servo",
            "lid-screw",
            "lead-to-base"
        ]
    );
}

#[test]
fn map_is_listed_when_there_is_one() {
    let shelf = copy();
    let index = shelf::index(shelf.path()).expect("지도가 있는 선반");
    let map = index.map.expect("지도");
    let edition = only_edition(&shelf.path().join("map"));
    assert_eq!(edition.file_name().expect("이름"), map.now.print.as_str());
    fs::remove_dir_all(shelf.path().join("map")).expect("지우기");
    let index = shelf::index(shelf.path()).expect("지도가 없는 선반");
    assert_eq!((index.map, index.robots.len()), (None, 2));
}

#[test]
fn new_robot_is_a_new_folder() {
    let shelf = copy();
    let place = shelf.path().join("boxcar/model");
    let from = only_edition(&place);
    let fresh = tempfile::tempdir().expect("임시 폴더");
    copy_into(&from, fresh.path());
    small::edit(&fresh.path().join("model.json"), |m| {
        m["robot"] = json!("boxman");
        m["title"] = json!("상자 사람");
        m["order"] = json!(0);
    });
    let name = print(fresh.path()).expect("지문");
    copy_into(fresh.path(), &shelf.path().join("boxman/model").join(name));
    let index = shelf::index(shelf.path()).expect("로봇 셋");
    let titles: Vec<_> = index.robots.iter().map(|r| r.title.as_str()).collect();
    assert_eq!(titles, ["상자 사람", "상자 팔", "상자 차"]);
}

#[test]
fn latest_design_is_now() {
    let shelf = copy();
    // 늦은 쪽이 앞선 글자로 시작해도(시간대가 달라도) 진짜로 나중인 것을 고른다
    let late = add(shelf.path(), "boxarm/boxes", "guide.json", |g| {
        g["made_at"] = json!("2026-12-30T23:00:00Z");
    });
    add(shelf.path(), "boxarm/boxes", "guide.json", |g| {
        g["made_at"] = json!("2026-12-31T07:00:00+09:00");
    });
    let index = shelf::index(shelf.path()).expect("판 셋");
    assert_eq!(index.robots[0].guides[0].now.print, late);
}

#[test]
fn two_editions_of_one_time_are_blocked() {
    let shelf = copy();
    add(shelf.path(), "boxarm/boxes", "guide.json", |g| {
        g["title"] = json!("다른 이름");
    });
    blocked(shelf.path(), &["boxarm/boxes", "같은 때"]);
}

#[test]
fn folder_not_named_by_its_print_is_blocked() {
    let shelf = copy();
    let from = only_edition(&shelf.path().join("boxarm/model"));
    small::edit(&from.join("model.json"), |m| m["title"] = json!("고침"));
    blocked(shelf.path(), &["boxarm/model/", "지문"]);
}

#[test]
fn robot_without_a_model_is_blocked() {
    let shelf = copy();
    fs::remove_dir_all(shelf.path().join("boxcar/model")).expect("지우기");
    blocked(shelf.path(), &["boxcar", "model"]);
}

#[test]
fn bundle_in_a_wrong_place_is_blocked() {
    let shelf = copy();
    fs::rename(
        shelf.path().join("boxarm/boxes"),
        shelf.path().join("boxarm/other"),
    )
    .expect("옮기기");
    blocked(shelf.path(), &["boxarm/other/", "boxes", "폴더와 다르다"]);
    let shelf = copy();
    fs::rename(shelf.path().join("boxcar"), shelf.path().join("Box car")).expect("옮기기");
    blocked(shelf.path(), &["Box car", "쓸 수 없다"]);
}

#[test]
fn broken_edition_names_its_folder() {
    let shelf = copy();
    let edition = only_edition(&shelf.path().join("boxarm/boxes"));
    fs::remove_file(edition.join("parts.glb")).expect("지우기");
    blocked(shelf.path(), &["boxarm/boxes/", "parts.glb"]);
}
