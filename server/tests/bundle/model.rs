//! 메인에 세우는 로봇 묶음의 검사.

use std::fs;

use serde_json::{Value, json};
use site_server::bundle::model::{self, MODEL_FILE, SHAPES_FILE};
use tempfile::TempDir;

use crate::small::{self, told};

const PLACE: &str = "boxarm/model";

/// `model.json`을 고친 묶음
fn edited(edit: impl FnOnce(&mut Value)) -> TempDir {
    let folder = small::copy(PLACE);
    small::edit(&folder.path().join(MODEL_FILE), edit);
    folder
}

fn blocked(folder: &TempDir, words: &[&str]) {
    told(
        &model::check(folder.path()).expect_err("막혀야 한다"),
        words,
    );
}

#[test]
fn good_bundles_pass() {
    let arm = model::check(&small::edition(PLACE)).expect("관절이 있는 로봇");
    assert_eq!(arm.joints.len(), 2);
    let car = model::check(&small::edition("boxcar/model")).expect("통째로 선 로봇");
    assert!(car.joints.is_empty());
}

#[test]
fn other_format_is_blocked() {
    blocked(&edited(|m| m["format"] = json!(2)), &["꼴 번호", "2"]);
}

#[test]
fn missing_file_is_blocked() {
    for file in [MODEL_FILE, SHAPES_FILE] {
        let folder = small::copy(PLACE);
        fs::remove_file(folder.path().join(file)).expect("지우기");
        blocked(&folder, &[file, "없다"]);
    }
}

#[test]
fn pieces_and_shapes_must_match() {
    let folder = edited(|m| m["pieces"][0]["id"] = json!("ghost"));
    blocked(&folder, &["ghost", "base", SHAPES_FILE]);
    let folder = edited(|m| m["pieces"][1]["id"] = json!("base"));
    blocked(&folder, &["덩어리 이름", "base", "두 번"]);
}

#[test]
fn shape_without_normals_is_blocked() {
    // 가이드의 부품 모양에는 법선이 없다. 메인은 빛을 셈해서 법선이 있어야 한다
    let folder = small::copy(PLACE);
    let parts = small::edition("boxarm/boxes").join("parts.glb");
    fs::copy(parts, folder.path().join(SHAPES_FILE)).expect("옮기기");
    blocked(&folder, &[SHAPES_FILE, "NORMAL"]);
}

#[test]
fn piece_must_hang_on_a_link() {
    blocked(
        &edited(|m| m["pieces"][0]["link"] = json!(3)),
        &["base", "링크 3"],
    );
    // 끝 링크에는 같이 돌 다음 관절이 없다
    let folder = edited(|m| {
        m["pieces"][0]["link"] = json!(2);
        m["pieces"][0]["turns"] = json!(true);
    });
    blocked(&folder, &["base", "다음 관절"]);
}

#[test]
fn poses_must_match_the_joints() {
    for stance in ["stand", "enter", "across", "down"] {
        let folder = edited(|m| m[stance]["pose"] = json!([1, 2, 3]));
        blocked(&folder, &[stance, "3개", "2개"]);
        model::check(edited(|m| m[stance] = json!({})).path()).expect("적지 않으면 모두 0이다");
    }
}

#[test]
fn joint_must_be_whole() {
    blocked(
        &edited(|m| m["joints"][1]["zero"] = json!([1, 0, 0])),
        &["관절 2", "열여섯"],
    );
    blocked(
        &edited(|m| m["joints"][0]["axis"] = json!([0, 0, 2])),
        &["관절 1", "axis"],
    );
}

#[test]
fn sizes_must_be_positive() {
    for (name, edit) in [
        (
            "view.fill",
            Box::new(|m: &mut Value| m["view"]["fill"] = json!(0)) as Box<dyn FnOnce(&mut Value)>,
        ),
        ("view.radius", Box::new(|m| m["view"]["radius"] = json!(-1))),
        (
            "view.shade.radius",
            Box::new(|m| m["view"]["shade"]["radius"] = json!(0)),
        ),
        (
            "gather.scale",
            Box::new(|m| m["gather"]["scale"] = json!(0)),
        ),
    ] {
        blocked(&edited(edit), &[name, "0보다"]);
    }
    blocked(
        &edited(|m| m["view"]["toward"] = json!([1, 1, 0])),
        &["view.toward"],
    );
}

#[test]
fn time_that_cannot_be_read_is_blocked() {
    blocked(
        &edited(|m| m["made_at"] = json!("어제")),
        &[MODEL_FILE, "때"],
    );
}
