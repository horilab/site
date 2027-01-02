//! 조립 가이드 묶음의 검사.

use std::fs;

use serde_json::{Value, json};
use site_server::bundle::guide::{self, GUIDE_FILE, PARTS_FILE, PARTS_LIMIT};
use site_server::bundle::print;
use site_server::types::Guide;
use tempfile::TempDir;

use crate::small::{self, told};

const PLACE: &str = "boxarm/boxes";

fn copy() -> TempDir {
    small::copy(PLACE)
}

/// `guide.json`을 고친 묶음
fn edited(edit: impl FnOnce(&mut Value)) -> TempDir {
    let folder = copy();
    small::edit(&folder.path().join(GUIDE_FILE), edit);
    folder
}

/// 막히고, 까닭에 이 말들이 모두 들어 있다
fn blocked(folder: &TempDir, before: Option<&Guide>, words: &[&str]) {
    told(
        &guide::check(folder.path(), before).expect_err("막혀야 한다"),
        words,
    );
}

#[test]
fn good_bundle_passes() {
    let guide = guide::check(&small::edition(PLACE), None).expect("바탕 묶음은 지나간다");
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
    let before = guide::check(&small::edition(PLACE), None).expect("앞 판");
    let gone = |g: &mut Value| {
        g["chapters"][0]["steps"]
            .as_array_mut()
            .expect("단계")
            .remove(1);
    };
    blocked(&edited(gone), Some(&before), &["lid-on-servo", "사라졌"]);

    let kept = edited(|g| {
        gone(g);
        g["removed"] = json!(["lid-on-servo"]);
    });
    guide::check(kept.path(), Some(&before)).expect("없앤 목록에 적으면 지나간다");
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
    data.resize(usize::try_from(PARTS_LIMIT).expect("크기") + 1, 0);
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
    let one = print(&small::edition(PLACE)).expect("지문");
    let copied = copy();
    assert_eq!(one, print(copied.path()).expect("지문"));
    let other = edited(|g| g["title"] = json!("다른 이름"));
    assert_ne!(one, print(other.path()).expect("지문"));
    assert_eq!(one.len(), 16);
}

#[test]
fn time_that_cannot_be_read_is_blocked() {
    for made_at in ["12월 31일", "2026-12-31 05:51", ""] {
        let folder = edited(|g| g["made_at"] = json!(made_at));
        blocked(&folder, None, &[GUIDE_FILE, "때"]);
    }
}

#[test]
fn words_need_a_tool() {
    // 공구 끝에 붙는 말이라, 공구가 없으면 화면이 둘 자리를 찾지 못한다
    let folder = edited(|guide| {
        let step = &mut guide["chapters"][0]["steps"][0];
        step.as_object_mut().expect("단계").remove("tool");
        step["marks"] = json!([{ "kind": "word", "text": "살살" }]);
    });
    blocked(&folder, None, &["공구가 없는데"]);
}

#[test]
fn push_may_stand_alone() {
    let mark = json!({ "kind": "push", "at": [0, 0, 9], "axis": [0, 0, 1], "radius": 2 });
    let folder = edited(|guide| guide["chapters"][0]["steps"][0]["marks"] = json!([mark]));
    guide::check(folder.path(), None).expect("묶음 없이 미는 화살도 된다");
    let folder = edited(|guide| {
        let mut far = mark.clone();
        far["moves"] = json!(9);
        guide["chapters"][0]["steps"][0]["marks"] = json!([far]);
    });
    blocked(&folder, None, &["묶음 9"]);
}
