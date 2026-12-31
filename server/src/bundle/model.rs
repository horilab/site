//! 메인에 세우는 로봇 하나의 묶음: `model.json`(이름, 관절, 서는 모습)과 `model.glb`(덩어리의 모양).
//!
//! `model.glb`의 꼴: 노드 이름이 덩어리의 이름이고 점마다 법선이 실려 있다. 붙은 링크의 좌표로 적고, 서 있는 모습에서
//! 바닥이 z = 0이다.

use std::path::Path;

use super::Fault;
use super::file::{numbered, read, shapes};
use super::rule::{is_unit, matches, names, time};
use crate::types::{MODEL_FORMAT, Model};

pub const MODEL_FILE: &str = "model.json";
pub const SHAPES_FILE: &str = "model.glb";

/// `model.json`이 넘으면 안 되는 크기 [바이트]. 관절 여섯에 덩어리 45개가 6 KB다
pub const MODEL_LIMIT: u64 = 1 << 16;
/// `model.glb`가 넘으면 안 되는 크기 [바이트]. 호리봇이 2 MB다
pub const SHAPES_LIMIT: u64 = 4 << 20;

/// 묶음을 읽고 검사한다
pub fn check(folder: &Path) -> Result<Model, Vec<Fault>> {
    let mut faults = Vec::new();
    let model = read(folder, MODEL_FILE, MODEL_LIMIT)
        .and_then(|data| numbered::<Model>(MODEL_FILE, &data, MODEL_FORMAT))
        .map_err(|fault| faults.push(fault));
    let shapes = read(folder, SHAPES_FILE, SHAPES_LIMIT)
        .and_then(|data| shapes(SHAPES_FILE, &data, &["POSITION", "NORMAL"]))
        .map_err(|fault| faults.push(fault));

    if let Ok(model) = &model {
        let pieces = model.pieces.iter().map(|piece| ("덩어리", &piece.id));
        names(
            [("로봇", &model.robot)].into_iter().chain(pieces),
            &mut faults,
        );
        faults.extend(time(MODEL_FILE, &model.made_at).err());
        body(model, &mut faults);
        scene(model, &mut faults);
        if let Ok(shapes) = &shapes {
            let listed = model.pieces.iter().map(|piece| &piece.id);
            matches(SHAPES_FILE, listed, shapes, &mut faults);
        }
    }
    match model {
        Ok(model) if faults.is_empty() => Ok(model),
        _ => Err(faults),
    }
}

/// 덩어리가 있는 링크에 붙었고, 관절과 관절각이 짝이 맞는가
fn body(model: &Model, faults: &mut Vec<Fault>) {
    let joints = model.joints.len();
    for piece in &model.pieces {
        let id = || piece.id.clone();
        if piece.link > joints {
            faults.push(Fault::NoSuchLink {
                piece: id(),
                link: piece.link,
            });
        } else if piece.turns && piece.link == joints {
            faults.push(Fault::NoNextJoint { piece: id() });
        }
    }
    for (i, joint) in model.joints.iter().enumerate() {
        if joint.zero.len() != 16 {
            faults.push(Fault::BadMatrix { joint: i + 1 });
        }
        if !is_unit(&joint.axis) {
            faults.push(Fault::NotUnit {
                place: format!("관절 {}", i + 1),
                what: "axis",
            });
        }
    }
    for (stance, pose) in [
        ("stand", &model.stand.pose),
        ("enter", &model.enter.pose),
        ("across", &model.across.pose),
        ("down", &model.down.pose),
    ] {
        if !pose.is_empty() && pose.len() != joints {
            faults.push(Fault::OtherPose {
                stance,
                found: pose.len(),
                joints,
            });
        }
    }
}

/// 비추는 자리와 모이는 자리의 숫자가 쓸 수 있는 값인가
fn scene(model: &Model, faults: &mut Vec<Fault>) {
    let place = || "메인".to_owned();
    if !is_unit(&model.view.toward) {
        faults.push(Fault::NotUnit {
            place: place(),
            what: "view.toward",
        });
    }
    for (what, size) in [
        ("view.fill", model.view.fill),
        ("view.radius", model.view.radius),
        ("view.shade.radius", model.view.shade.radius),
        ("gather.scale", model.gather.scale),
    ] {
        if size <= 0.0 {
            faults.push(Fault::NotPositive {
                place: place(),
                what,
            });
        }
    }
}
