//! `site` 명령.
//!
//!     site check <묶음 폴더> [--before <앞 판 폴더>]    묶음을 검사한다. 틀린 곳이 있으면 모두 적고 1로 끝난다
//!     site print <묶음 폴더>                            내용의 지문 (폴더 이름으로 쓴다)
//!     site index <선반>                                 폴더를 훑어 지금 판을 가리키는 index.json을 쓴다
//!     site schema <폴더>                                타입에서 정의 파일(JSON Schema)을 뽑는다
//!     site serve                                        저장 서버를 띄운다 (설정은 serve.rs의 표)
//!     site health                                       떠 있는 서버가 괜찮은지 묻는다

use std::env;
use std::fs;
use std::path::Path;
use std::process::ExitCode;

use site_server::bundle::{self, Fault, guide, map, model, shelf};
use site_server::serve::{self, Settings};
use site_server::types;

const USAGE: &str = "쓰는 법: site check <묶음 폴더> [--before <앞 판 폴더>] | site print <묶음 폴더> | site index <선반> | site schema <폴더> | site serve | site health";

fn main() -> ExitCode {
    let args: Vec<String> = env::args().skip(1).collect();
    let args: Vec<&str> = args.iter().map(String::as_str).collect();
    let done = match args[..] {
        ["check", folder] => check(folder, None),
        ["check", folder, "--before", before] => check(folder, Some(before)),
        ["print", folder] => bundle::print(Path::new(folder))
            .map(|print| println!("{print}"))
            .map_err(|e| format!("{folder}: {e}")),
        ["index", folder] => index(folder),
        ["schema", folder] => schema(Path::new(folder)),
        ["serve"] => Settings::read().and_then(|settings| turn(serve::run(settings))),
        ["health"] => turn(serve::health()),
        _ => Err(USAGE.to_owned()),
    };
    match done {
        Ok(()) => ExitCode::SUCCESS,
        Err(why) => {
            eprintln!("{why}");
            ExitCode::FAILURE
        }
    }
}

/// 일꾼은 둘이면 된다: 화면 몇과 Claude 하나가 부른다
fn turn(work: impl Future<Output = Result<(), String>>) -> Result<(), String> {
    tokio::runtime::Builder::new_multi_thread()
        .worker_threads(2)
        .enable_all()
        .build()
        .map_err(|e| e.to_string())?
        .block_on(work)
}

/// 묶음의 갈래는 든 파일로 안다
fn check(folder: &str, before: Option<&str>) -> Result<(), String> {
    let wrong = |folder: &str, faults: Vec<Fault>| {
        let lines: Vec<String> = faults.iter().map(|fault| format!("- {fault}")).collect();
        format!("{folder}: 틀린 곳 {}\n{}", faults.len(), lines.join("\n"))
    };
    if Path::new(folder).join(model::MODEL_FILE).exists() {
        let model = model::check(Path::new(folder)).map_err(|faults| wrong(folder, faults))?;
        println!(
            "{folder}: {} 덩어리 {}, 관절 {}",
            model.title,
            model.pieces.len(),
            model.joints.len()
        );
        return Ok(());
    }
    if Path::new(folder).join(map::MAP_FILE).exists() {
        let map = map::check(Path::new(folder)).map_err(|faults| wrong(folder, faults))?;
        println!(
            "{folder}: 전체 지도 프로그램 {}, 꾸러미 {}, 흐름 {}",
            map.system.programs.len(),
            map.code.packages.len(),
            map.flows.len()
        );
        return Ok(());
    }
    let read = |folder: &str, before: Option<&types::Guide>| {
        guide::check(Path::new(folder), before).map_err(|faults| wrong(folder, faults))
    };
    let before = before.map(|folder| read(folder, None)).transpose()?;
    let guide = read(folder, before.as_ref())?;
    println!(
        "{folder}: {} 부품 {}, 장 {}, 단계 {}",
        guide.title,
        guide.parts.len(),
        guide.chapters.len(),
        guide.steps().count()
    );
    Ok(())
}

/// 옆에 다 쓴 뒤 바꿔 끼운다: 도중에 끊겨도 앞의 표가 남는다
fn index(folder: &str) -> Result<(), String> {
    let shelf = Path::new(folder);
    let index = shelf::index(shelf).map_err(|wrong| {
        let lines: Vec<String> = wrong
            .iter()
            .map(|(place, fault)| format!("- {place}: {fault}"))
            .collect();
        format!("{folder}: 틀린 곳 {}\n{}", wrong.len(), lines.join("\n"))
    })?;
    let path = shelf.join(shelf::INDEX_FILE);
    let fresh = path.with_extension("json.new");
    write_json(&fresh, &index)?;
    fs::rename(&fresh, &path).map_err(|e| format!("{}: {e}", path.display()))?;
    for robot in &index.robots {
        let guides: Vec<String> = robot
            .guides
            .iter()
            .map(|guide| format!("{} {}단계", guide.title, guide.steps.len()))
            .collect();
        let guides = if guides.is_empty() {
            "가이드 없음".to_owned()
        } else {
            guides.join(", ")
        };
        println!("{}: {guides}", robot.title);
    }
    Ok(())
}

fn schema(folder: &Path) -> Result<(), String> {
    fs::create_dir_all(folder).map_err(|e| format!("{}: {e}", folder.display()))?;
    for (name, schema) in types::schemas() {
        write_json(&folder.join(format!("{name}.json")), &schema)?;
    }
    Ok(())
}

fn write_json(path: &Path, value: &impl serde::Serialize) -> Result<(), String> {
    let text = serde_json::to_string_pretty(value).expect("JSON으로 쓴다") + "\n";
    fs::write(path, text).map_err(|e| format!("{}: {e}", path.display()))
}
