//! 일부러 틀린 묶음이 모두 까닭과 함께 막히는지 본다 (docs/decisions/0001-site-build.md의 묶음).
//!
//! 바탕은 시험용 작은 묶음(`fixtures/small/`)이고, 시험마다 임시 폴더에 옮겨 한 곳만 틀리게 고친다.

use std::fs;
use std::path::{Path, PathBuf};

use serde_json::{Value, json};
use site_server::bundle::{self, GUIDE_FILE, PARTS_FILE};
use site_server::types::Guide;
use tempfile::TempDir;

fn small() -> PathBuf {
    Path::new(env!("CARGO_MANIFEST_DIR")).join("../fixtures/small")
}

/// 작은 묶음을 옮겨 온 폴더
fn copy() -> TempDir {
    let folder = tempfile::tempdir().expect("임시 폴더");
    for file in [GUIDE_FILE, PARTS_FILE] {
        fs::copy(small().join(file), folder.path().join(file)).expect("옮기기");
    }
    folder
}

/// `guide.json`을 고친 묶음
fn edited(edit: impl FnOnce(&mut Value)) -> TempDir {
    let folder = copy();
    let path = folder.path().join(GUIDE_FILE);
    let mut guide: Value = serde_json::from_slice(&fs::read(&path).expect("읽기")).expect("JSON");
    edit(&mut guide);
    fs::write(&path, guide.to_string()).expect("쓰기");
    folder
}

/// 막히고, 까닭에 이 말들이 모두 들어 있다
fn blocked(folder: &TempDir, before: Option<&Guide>, words: &[&str]) {
    let faults = bundle::check(folder.path(), before).expect_err("막혀야 한다");
    let text = faults
        .iter()
        .map(ToString::to_string)
        .collect::<Vec<_>>()
        .join("\n");
    for word in words {
        assert!(text.contains(word), "까닭에 '{word}'가 없다:\n{text}");
    }
}

#[test]
fn good_bundle_passes() {
    let guide = bundle::check(&small(), None).expect("바탕 묶음은 지나간다");
    assert_eq!(guide.parts.len(), 5);
    assert_eq!(guide.steps().count(), 4);
}

#[test]
fn other_format_is_blocked() {
    blocked(&edited(|g| g["format"] = json!(2)), None, &["꼴 번호", "2"]);
}

#[test]
fn missing_part_is_blocked() {
    let folder = edited(|g| g["chapters"][0]["steps"][1]["placed"] = json!(["base", "ghost"]));
    blocked(&folder, None, &["lid-on-servo", "ghost"]);
}

#[test]
fn part_name_used_twice_is_blocked() {
    let folder = edited(|g| g["parts"][1]["id"] = json!("base"));
    blocked(&folder, None, &["부품 이름", "base", "두 번"]);
}

#[test]
fn step_name_used_twice_is_blocked() {
    let folder = edited(|g| g["chapters"][1]["steps"][0]["id"] = json!("servo-into-base"));
    blocked(&folder, None, &["단계 이름", "servo-into-base", "두 번"]);
}

#[test]
fn step_gone_without_a_word_is_blocked() {
    let before = bundle::check(&small(), None).expect("앞 판");
    let gone = |g: &mut Value| {
        g["chapters"][0]["steps"]
            .as_array_mut()
            .expect("단계")
            .remove(1);
    };
    blocked(&edited(gone), Some(&before), &["lid-on-servo", "사라졌"]);

    let told = edited(|g| {
        gone(g);
        g["removed"] = json!(["lid-on-servo"]);
    });
    bundle::check(told.path(), Some(&before)).expect("없앤 목록에 적으면 지나간다");
}

#[test]
fn missing_file_is_blocked() {
    for file in [GUIDE_FILE, PARTS_FILE] {
        let folder = copy();
        fs::remove_file(folder.path().join(file)).expect("지우기");
        blocked(&folder, None, &[file, "없다"]);
    }
}

#[test]
fn cut_off_file_is_blocked() {
    for file in [GUIDE_FILE, PARTS_FILE] {
        let folder = copy();
        let path = folder.path().join(file);
        let whole = fs::read(&path).expect("읽기");
        for keep in [whole.trim_ascii_end().len() - 1, whole.len() / 2, 10, 0] {
            fs::write(&path, &whole[..keep]).expect("쓰기");
            blocked(&folder, None, &[file]);
        }
    }
}

#[test]
fn too_big_file_is_blocked() {
    let folder = copy();
    let path = folder.path().join(PARTS_FILE);
    let mut data = fs::read(&path).expect("읽기");
    data.resize(usize::try_from(bundle::PARTS_LIMIT).expect("크기") + 1, 0);
    fs::write(&path, data).expect("쓰기");
    blocked(&folder, None, &[PARTS_FILE, "크다"]);
}

#[test]
fn shapes_and_parts_must_match() {
    // 목록에 있는 부품의 모양이 없거나, 목록에 없는 모양이 들어 있다
    let folder = edited(|g| g["parts"][4]["id"] = json!("lead-2"));
    blocked(&folder, None, &["lead-2", PARTS_FILE]);
}

#[test]
fn unknown_field_is_blocked() {
    let folder = edited(|g| g["chapters"][0]["steps"][0]["note"] = json!("모르는 칸"));
    blocked(&folder, None, &[GUIDE_FILE, "note"]);
}

#[test]
fn bad_step_name_is_blocked() {
    for name in ["받침-3", "Servo", "servo_into", "-servo", ""] {
        let folder = edited(|g| g["chapters"][0]["steps"][0]["id"] = json!(name));
        blocked(&folder, None, &["단계 이름", name]);
    }
}

#[test]
fn turn_must_point_at_a_move() {
    let folder = edited(|g| g["chapters"][1]["steps"][0]["tool"]["turns"][0]["moves"] = json!(3));
    blocked(&folder, None, &["lid-screw", "묶음"]);
}

#[test]
fn print_is_of_the_content_only() {
    let one = bundle::print(&small()).expect("지문");
    let copied = copy();
    assert_eq!(one, bundle::print(copied.path()).expect("지문"));
    let other = edited(|g| g["title"] = json!("다른 이름"));
    assert_ne!(one, bundle::print(other.path()).expect("지문"));
    assert_eq!(one.len(), 16);
}
